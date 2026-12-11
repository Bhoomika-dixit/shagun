-- Apply after host-schema.sql. Phase 1: publish/unpublish a wishlist, no ledger or payments.
begin;

create table public.weddings (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null unique references auth.users(id) on delete cascade,
  couple text not null check (char_length(btrim(couple)) between 1 and 100),
  share_token uuid not null unique default gen_random_uuid(),
  published boolean not null default false
);

create table public.wishlist_items (
  wedding_id uuid not null references public.weddings(id) on delete cascade,
  item_key text not null check (item_key ~ '^[A-Za-z0-9_-]{1,100}$'),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  target_paise integer not null check (target_paise between 1 and 999999999),
  position integer not null check (position between 1 and 50),
  active boolean not null default true,
  primary key (wedding_id, item_key)
);

alter table public.weddings enable row level security;
alter table public.wishlist_items enable row level security;
revoke all on public.weddings, public.wishlist_items from public, anon, authenticated;
grant select (host_id, share_token, published) on public.weddings to authenticated;
create policy "Host reads their own link status" on public.weddings for select to authenticated
  using (host_id = (select auth.uid()));

-- Copy only the public fields of the most recently saved setup. A failed publish
-- rolls back the whole snapshot. No host IDs, guests, or UPI details are returned.
create function public.publish_guest_wishlist() returns uuid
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
  if jsonb_array_length(saved->'wishes') not between 1 and 50 then
    raise exception 'Save at least one wishlist item before publishing' using errcode = '22023';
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

create function public.disable_guest_wishlist() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in before disabling a link' using errcode = '42501';
  end if;
  update public.weddings set published = false where host_id = auth.uid();
end;
$$;

-- The only anonymous read surface is exactly one published wedding by its
-- unguessable token. Unknown and disabled tokens both return null.
create function public.read_guest_wishlist(link_token uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'couple', w.couple,
    'wishes', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.item_key, 'name', i.name, 'targetPaise', i.target_paise) order by i.position)
      from public.wishlist_items i where i.wedding_id = w.id and i.active
    ), '[]'::jsonb)
  )
  from public.weddings w where w.share_token = link_token and w.published;
$$;

revoke all on function public.publish_guest_wishlist(), public.disable_guest_wishlist(), public.read_guest_wishlist(uuid)
  from public, anon, authenticated;
grant execute on function public.publish_guest_wishlist(), public.disable_guest_wishlist() to authenticated;
grant execute on function public.read_guest_wishlist(uuid) to anon, authenticated;
commit;
