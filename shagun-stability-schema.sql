-- Apply after demo-ledger-schema.sql. Replaces two functions in place.
-- Existing tokens, ledger rows, and function permissions are unchanged.
begin;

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
  if jsonb_typeof(saved->'wishes') is distinct from 'array' then
    raise exception 'Invalid wishlist' using errcode = '22023';
  end if;
  if jsonb_array_length(saved->'wishes') = 0 then
    -- Saving only edits the draft. Explicit publish makes an empty wishlist
    -- unavailable, preserving its token and all previous ledger entries.
    update public.weddings set published = false where host_id = owner_id;
    return null;
  elsif jsonb_array_length(saved->'wishes') > 50 then
    raise exception 'Keep the wishlist to 50 items' using errcode = '22023';
  end if;

  insert into public.weddings (host_id, couple, published)
    values (owner_id, btrim(saved->>'couple'), true)
    on conflict (host_id) do update set couple = excluded.couple, published = true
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
  select id into wedding_key from public.weddings
    where share_token = link_token and published for no key update;
  if not found then return false; end if;

  select * into prior from public.demo_gifts
    where wedding_id = wedding_key and request_key = dedup_key;
  if found then
    return prior.item_key = wish_key and prior.amount_paise = gift_paise
      and prior.display_name is not distinct from cleaned_name;
  end if;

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

commit;
