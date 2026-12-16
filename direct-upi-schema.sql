-- Apply after shagun-review-fixes-schema.sql. No existing invite is opted in.
begin;

alter table public.weddings add column published_upi text
  check (published_upi is null or (char_length(published_upi) <= 100
    and published_upi ~* '^[a-z0-9._-]+@[a-z0-9][a-z0-9.-]*$'));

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

  insert into public.weddings (host_id, couple, published, published_guests, published_upi)
    values (owner_id, btrim(saved->>'couple'), true, saved->'guests',
      case when saved->'directUpi' = 'true'::jsonb then nullif(btrim(saved->>'upi'), '') end)
    on conflict (host_id) do update
      set couple = excluded.couple, published = true, published_guests = excluded.published_guests, published_upi = excluded.published_upi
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

create or replace function public.read_guest_wishlist(link_token uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'couple', w.couple,
    'wishes', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.item_key, 'name', i.name, 'targetPaise', i.target_paise) order by i.position)
      from public.wishlist_items i where i.wedding_id = w.id and i.active
    ), '[]'::jsonb)
  ) || case when w.published_upi is not null then jsonb_build_object('directUpi', w.published_upi) else '{}'::jsonb end
  from public.weddings w where w.share_token = link_token and w.published;
$$;

-- Direct transfer reports are not receipts. Only the gift's host can confirm.
create table public.upi_gifts (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null,
  item_key text not null,
  wish_name text not null,
  amount_paise integer not null check (amount_paise between 1 and 999999999),
  display_name text check (display_name is null or char_length(display_name) between 1 and 100),
  reference text not null check (reference ~ '^[A-Z0-9]{6,35}$'),
  request_key uuid not null,
  confirmed boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  foreign key (wedding_id, item_key) references public.wishlist_items(wedding_id, item_key) on delete cascade,
  unique (wedding_id, request_key),
  unique (wedding_id, reference)
);
create index upi_gifts_recent_idx on public.upi_gifts(wedding_id, created_at desc);
alter table public.upi_gifts enable row level security;
revoke all on public.upi_gifts from public, anon, authenticated;
grant select (id,wedding_id,wish_name,amount_paise,display_name,reference,confirmed,created_at),
  update (confirmed) on public.upi_gifts to authenticated;
create policy "Host reads own UPI reports" on public.upi_gifts for select to authenticated
  using (wedding_id in (select id from public.weddings where host_id = (select auth.uid())));
create policy "Host confirms own UPI reports" on public.upi_gifts for update to authenticated
  using (not confirmed and wedding_id in (select id from public.weddings where host_id = (select auth.uid())))
  with check (confirmed and wedding_id in (select id from public.weddings where host_id = (select auth.uid())));

create function shagun_private.save_upi_report(
  link_token uuid, wish_key text, gift_paise integer, guest_name text, payment_ref text, dedup_key uuid
) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  wedding public.weddings%rowtype;
  prior public.upi_gifts%rowtype;
  wish_label text;
  cleaned_name text := nullif(btrim(guest_name), '');
  ref text := upper(btrim(payment_ref));
  checked_at timestamptz := clock_timestamp();
  last_minute integer;
  last_hour integer;
begin
  if link_token is null or dedup_key is null or wish_key is null or
     wish_key !~ '^[A-Za-z0-9_-]{1,100}$' or gift_paise is null or
     gift_paise not between 1 and 999999999 or char_length(cleaned_name) > 100 or
     ref is null or ref !~ '^[A-Z0-9]{6,35}$' then
    raise exception 'Invalid UPI report' using errcode = '22023';
  end if;

  -- Serialize report throttling and publish/pause decisions per wedding.
  select * into wedding from public.weddings where share_token = link_token for no key update;
  if not found then return false; end if;
  select * into prior from public.upi_gifts where wedding_id = wedding.id and request_key = dedup_key;
  if found then
    return prior.item_key = wish_key and prior.amount_paise = gift_paise
      and prior.display_name is not distinct from cleaned_name and prior.reference = ref;
  end if;
  if not wedding.published or wedding.published_upi is null then return false; end if;
  select name into wish_label from public.wishlist_items
    where wedding_id = wedding.id and item_key = wish_key and active;
  if not found then return false; end if;

  checked_at := clock_timestamp();
  select count(*) filter (where created_at > checked_at - interval '1 minute'), count(*)
    into last_minute,last_hour from public.upi_gifts
    where wedding_id = wedding.id and created_at > checked_at - interval '1 hour';
  if last_minute >= 30 or last_hour >= 240 then
    raise exception 'Too many reports' using errcode = 'PT429';
  end if;

  insert into public.upi_gifts(wedding_id,item_key,wish_name,amount_paise,display_name,reference,request_key,created_at)
    values(wedding.id,wish_key,wish_label,gift_paise,cleaned_name,ref,dedup_key,checked_at)
    on conflict (wedding_id,reference) do nothing;
  return found;
end;
$$;

create function public.record_upi_report(
  link_token uuid, wish_key text, gift_paise integer, guest_name text, payment_ref text, dedup_key uuid
) returns boolean
language sql security invoker set search_path = ''
as $$
  select shagun_private.save_upi_report(link_token,wish_key,gift_paise,guest_name,payment_ref,dedup_key);
$$;

revoke all on function shagun_private.save_upi_report(uuid,text,integer,text,text,uuid),
  public.record_upi_report(uuid,text,integer,text,text,uuid) from public, anon, authenticated;
grant execute on function shagun_private.save_upi_report(uuid,text,integer,text,text,uuid),
  public.record_upi_report(uuid,text,integer,text,text,uuid) to anon, authenticated;

commit;
