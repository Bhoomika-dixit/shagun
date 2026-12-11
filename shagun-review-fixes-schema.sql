-- Phase 1: apply after guest-name-schema.sql; compatible with both host builds.
begin;

alter table public.host_setups add column revision uuid not null default gen_random_uuid();

create function shagun_guest_private.valid_host_setup(draft jsonb) returns boolean
language plpgsql immutable set search_path = ''
as $$
declare
  entry jsonb;
  entries jsonb;
  entry_ids text[];
begin
  if jsonb_typeof(draft) is distinct from 'object'
     or octet_length(draft::text) > 150000
     or jsonb_typeof(draft->'couple') is distinct from 'string'
     or char_length(btrim(draft->>'couple')) not between 1 and 100
     or jsonb_typeof(draft->'upi') is distinct from 'string'
     or char_length(draft->>'upi') > 100
     or (draft->>'upi' <> '' and draft->>'upi' !~* '^[a-z0-9._-]+@[a-z0-9][a-z0-9.-]*$')
     or jsonb_typeof(draft->'guests') is distinct from 'array'
     or jsonb_typeof(draft->'wishes') is distinct from 'array' then
    return false;
  end if;

  if jsonb_array_length(draft->'guests') > 250 or jsonb_array_length(draft->'wishes') > 50 then
    return false;
  end if;

  foreach entries in array array[draft->'guests', draft->'wishes'] loop
    entry_ids := array[]::text[];
    for entry in select value from jsonb_array_elements(entries) loop
      if jsonb_typeof(entry->'id') is distinct from 'string'
         or entry->>'id' !~ '^[A-Za-z0-9_-]{1,100}$'
         or entry->>'id' = any(entry_ids)
         or jsonb_typeof(entry->'name') is distinct from 'string'
         or char_length(btrim(entry->>'name')) not between 1 and 100 then
        return false;
      end if;
      entry_ids := array_append(entry_ids, entry->>'id');
    end loop;
  end loop;

  for entry in select value from jsonb_array_elements(draft->'guests') loop
    if jsonb_typeof(entry->'language') is distinct from 'string'
       or entry->>'language' not in ('', 'en', 'hi', 'kn', 'gu') then
      return false;
    end if;
  end loop;

  for entry in select value from jsonb_array_elements(draft->'wishes') loop
    if jsonb_typeof(entry->'targetPaise') is distinct from 'number'
       or entry->>'targetPaise' !~ '^[1-9][0-9]{0,8}$' then
      return false;
    end if;
  end loop;

  return true;
end;
$$;

-- Existing malformed rows can still be loaded and repaired by their owners.
alter table public.host_setups add constraint host_setup_fields_valid
  check (shagun_guest_private.valid_host_setup(setup)) not valid;

-- An older client can still write while the app is being rolled out. It must
-- also advance the revision so a newer client cannot silently overwrite it.
create function shagun_guest_private.rotate_host_setup_revision() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.revision := gen_random_uuid();
  return new;
end;
$$;

create trigger rotate_host_setup_revision
  before update on public.host_setups
  for each row execute function shagun_guest_private.rotate_host_setup_revision();

create function public.save_host_setup(new_setup jsonb, expected_revision uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  saved_revision uuid;
begin
  if owner_id is null then
    raise exception 'Sign in before saving' using errcode = '42501';
  end if;
  if expected_revision is null then
    insert into public.host_setups (host_id, setup)
    values (owner_id, new_setup)
    on conflict (host_id) do nothing
    returning revision into saved_revision;
  else
    update public.host_setups
    set setup = new_setup
    where host_id = owner_id and revision = expected_revision
    returning revision into saved_revision;
  end if;
  -- A lost response can be retried safely when the same setup is still saved.
  if saved_revision is null then
    select revision into saved_revision from public.host_setups
      where host_id = owner_id and setup = new_setup;
  end if;
  return saved_revision;
end;
$$;

-- Keep INSERT and UPDATE available for the live and rollback builds during rollout.
revoke all on function public.save_host_setup(jsonb, uuid) from public, anon, authenticated;
grant execute on function public.save_host_setup(jsonb, uuid) to authenticated;

alter table public.weddings add column published_guests jsonb not null default '[]'::jsonb;

-- Preserve the guest matches already available on existing enabled invitations.
update public.weddings w
set published_guests = h.setup->'guests'
from public.host_setups h
where h.host_id = w.host_id and w.published;

create or replace function public.publish_guest_wishlist() returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  saved jsonb;
  wedding_key uuid;
  token uuid;
begin
  if owner_id is null then
    raise exception 'Sign in before publishing' using errcode = '42501';
  end if;
  select setup into saved from public.host_setups where host_id = owner_id;
  if saved is null then
    raise exception 'Save your wedding setup before publishing' using errcode = '22023';
  end if;
  if not shagun_guest_private.valid_host_setup(saved) then
    raise exception 'Repair and save the wedding setup before publishing' using errcode = '22023';
  end if;
  if jsonb_array_length(saved->'wishes') = 0 then
    -- Saving only edits the draft. Explicit publish makes an empty wishlist
    -- unavailable, preserving its token and all previous ledger entries.
    update public.weddings set published = false where host_id = owner_id;
    return null;
  end if;

  insert into public.weddings (host_id, couple, published, published_guests)
    values (owner_id, btrim(saved->>'couple'), true, saved->'guests')
    on conflict (host_id) do update
      set couple = excluded.couple, published = true, published_guests = excluded.published_guests
    returning id, share_token into wedding_key, token;

  update public.wishlist_items set active = false where wedding_id = wedding_key and active;
  insert into public.wishlist_items (wedding_id, item_key, name, target_paise, position)
    select wedding_key, item->>'id', btrim(item->>'name'), (item->>'targetPaise')::integer, pos::integer
    from jsonb_array_elements(saved->'wishes') with ordinality as entries(item, pos)
    on conflict (wedding_id, item_key) do update
      set name = excluded.name, target_paise = excluded.target_paise,
          position = excluded.position, active = true;
  return token;
end;
$$;

create or replace function shagun_private.save_demo_gift(
  link_token uuid, wish_key text, gift_paise integer, guest_name text, dedup_key uuid
) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  wedding_key uuid;
  wish_label text;
  link_published boolean;
  cleaned_name text := nullif(btrim(guest_name), '');
  prior public.demo_gifts%rowtype;
  decision_at timestamptz;
  last_minute integer;
  last_hour integer;
begin
  if link_token is null or dedup_key is null or wish_key is null
     or wish_key !~ '^[A-Za-z0-9_-]{1,100}$'
     or gift_paise is null or gift_paise not between 1 and 999999999
     or char_length(cleaned_name) > 100 then
    raise exception 'Invalid gift' using errcode = '22023';
  end if;

  -- Serialize rate decisions for a wedding, and order them with publish and
  -- disable. Other weddings use different locks.
  select id, published into wedding_key, link_published from public.weddings
    where share_token = link_token for no key update;
  if not found then return false; end if;

  select * into prior from public.demo_gifts
    where wedding_id = wedding_key and request_key = dedup_key;
  if found then
    return prior.item_key = wish_key and prior.amount_paise = gift_paise
      and prior.display_name is not distinct from cleaned_name;
  end if;

  if not link_published then return false; end if;

  select name into wish_label from public.wishlist_items
    where wedding_id = wedding_key and item_key = wish_key and active;
  if not found then return false; end if;

  -- The wedding/time index bounds this read to recent rows. Replays were
  -- resolved above and do not consume new-gift capacity.
  decision_at := clock_timestamp();
  select count(*) filter (where created_at > decision_at - interval '1 minute'), count(*)
    into last_minute, last_hour
    from public.demo_gifts
    where wedding_id = wedding_key and created_at > decision_at - interval '1 hour';
  if last_minute >= 20 or last_hour >= 100 then
    raise exception 'Demo gift limit reached; try again later' using errcode = 'PT429';
  end if;

  insert into public.demo_gifts (wedding_id, item_key, wish_name, amount_paise, display_name, request_key, created_at)
    values (wedding_key, wish_key, wish_label, gift_paise, cleaned_name, dedup_key, decision_at);
  return true;
end;
$$;

create or replace function public.match_guest_name(link_token uuid, typed_name text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  wedding_key uuid;
  roster jsonb;
  normalized text;
  lookup_time timestamptz := date_trunc('minute', statement_timestamp());
  check_count integer;
  hits integer;
  matched_name text;
  matched_language text;
begin
  if typed_name is null or char_length(typed_name) not between 1 and 100 then return null; end if;
  normalized := lower(btrim(regexp_replace(typed_name, '[[:space:]]+', ' ', 'g')));
  if normalized = '' then return null; end if;

  select w.id, w.published_guests into wedding_key, roster
    from public.weddings w
    where w.share_token = link_token and w.published;
  if wedding_key is null or jsonb_typeof(roster) is distinct from 'array' then return null; end if;
  if jsonb_array_length(roster) = 0 then return null; end if;

  -- One bounded counter row per wedding; never store lookup names.
  insert into shagun_guest_private.guest_name_limits as limits (wedding_id, window_start, checks)
    values (wedding_key, lookup_time, 1)
    on conflict (wedding_id) do update set
      window_start = greatest(limits.window_start, excluded.window_start),
      checks = case when limits.window_start < excluded.window_start then 1 else limits.checks + 1 end
    where limits.window_start < excluded.window_start or limits.checks < 120
    returning checks into check_count;
  if check_count is null then
    raise exception 'Guest name checking is busy' using errcode = 'PT429';
  end if;

  select count(*), min(g->>'name'), min(g->>'language')
    into hits, matched_name, matched_language
    from jsonb_array_elements(roster) as guests(g)
    where jsonb_typeof(g->'name') = 'string'
      and char_length(g->>'name') between 1 and 100
      and lower(btrim(regexp_replace(g->>'name', '[[:space:]]+', ' ', 'g'))) = normalized;

  -- Duplicate display names are ambiguous: let the guest use the typed name in English.
  if hits <> 1 then return null; end if;
  return jsonb_build_object('name', btrim(matched_name), 'language',
    case when matched_language in ('hi', 'kn', 'gu') then matched_language else 'en' end);
end;
$$;

commit;
