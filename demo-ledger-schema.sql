-- Apply after host-schema.sql and guest-link-schema.sql.
-- Demo-only by construction: no payment status or balance can be written here.
begin;

create table public.demo_gifts (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references public.weddings(id) on delete cascade,
  item_key text not null,
  wish_name text not null,
  amount_paise integer not null check (amount_paise between 1 and 999999999),
  display_name text check (display_name is null or char_length(display_name) between 1 and 100),
  request_key uuid not null,
  created_at timestamptz not null default now(),
  foreign key (wedding_id, item_key) references public.wishlist_items (wedding_id, item_key) on delete cascade,
  unique (wedding_id, request_key)
);

create index demo_gifts_wedding_recent_idx on public.demo_gifts (wedding_id, created_at desc, id desc);
create index demo_gifts_wish_idx on public.demo_gifts (wedding_id, item_key);

alter table public.demo_gifts enable row level security;
revoke all on public.demo_gifts from public, anon, authenticated;
grant select (id, wish_name, amount_paise, display_name, created_at) on public.demo_gifts to authenticated;
-- RLS needs the wedding IDs, but grants no visibility into anyone else's wedding.
grant select (id) on public.weddings to authenticated;
create policy "Host reads their own demo gifts" on public.demo_gifts for select to authenticated
  using (wedding_id in (select id from public.weddings where host_id = (select auth.uid())));

create schema if not exists shagun_private;
revoke all on schema shagun_private from public, anon, authenticated;
grant usage on schema shagun_private to anon, authenticated;

-- The private worker uses the unlisted wedding token as the guest's capability.
-- It returns no row details and can only insert into the separate demo table.
create function shagun_private.save_demo_gift(
  link_token uuid, wish_key text, gift_paise integer, guest_name text, dedup_key uuid
) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  wedding_key uuid;
  wish_label text;
  cleaned_name text := nullif(btrim(guest_name), '');
  prior public.demo_gifts%rowtype;
begin
  if link_token is null or dedup_key is null or wish_key is null
     or wish_key !~ '^[A-Za-z0-9_-]{1,100}$'
     or gift_paise is null or gift_paise not between 1 and 999999999
     or char_length(cleaned_name) > 100 then
    raise exception 'Invalid gift' using errcode = '22023';
  end if;

  -- Serialize against link changes and wishlist replacement, which lock the
  -- wedding row first. Concurrent gifts may still take the shared lock.
  select id into wedding_key from public.weddings
    where share_token = link_token and published for share;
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

  insert into public.demo_gifts (wedding_id, item_key, wish_name, amount_paise, display_name, request_key)
    values (wedding_key, wish_key, wish_label, gift_paise, cleaned_name, dedup_key)
    on conflict (wedding_id, request_key) do nothing;
  if found then return true; end if;

  select * into prior from public.demo_gifts
    where wedding_id = wedding_key and request_key = dedup_key;
  return found and prior.item_key = wish_key and prior.amount_paise = gift_paise
    and prior.display_name is not distinct from cleaned_name;
end;
$$;

create function public.record_demo_gift(
  link_token uuid, wish_key text, gift_paise integer, guest_name text, dedup_key uuid
) returns boolean
language sql security invoker set search_path = ''
as $$
  select shagun_private.save_demo_gift(link_token, wish_key, gift_paise, guest_name, dedup_key);
$$;

revoke all on function shagun_private.save_demo_gift(uuid,text,integer,text,uuid),
  public.record_demo_gift(uuid,text,integer,text,uuid) from public, anon, authenticated;
grant execute on function shagun_private.save_demo_gift(uuid,text,integer,text,uuid),
  public.record_demo_gift(uuid,text,integer,text,uuid) to anon, authenticated;

commit;
