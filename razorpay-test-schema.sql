-- Additive and safe to deploy before the app. No existing payment or demo rows change.
begin;
create table public.razorpay_test_gifts (
  id uuid primary key,
  wedding_id uuid references public.weddings(id) on delete cascade,
  item_key text not null,
  wish_name text not null,
  amount_paise integer not null check (amount_paise between 100 and 999999999),
  display_name text check (char_length(display_name) between 1 and 100),
  order_id text unique,
  payment_id text unique,
  created_at timestamptz not null default now(),
  captured_at timestamptz,
  check ((payment_id is null) = (captured_at is null)),
  check (payment_id is null or order_id is not null)
);
create index razorpay_test_gifts_recent_idx on public.razorpay_test_gifts (wedding_id, created_at desc);
alter table public.razorpay_test_gifts enable row level security;
revoke all on public.razorpay_test_gifts from public, anon, authenticated;
grant select, insert, update on public.razorpay_test_gifts to service_role;
grant select (id, wish_name, amount_paise, display_name, captured_at) on public.razorpay_test_gifts to authenticated;
create policy "Hosts read only their captured test gifts" on public.razorpay_test_gifts
  for select to authenticated using (
    captured_at is not null and wedding_id in (
      select id from public.weddings where host_id = (select auth.uid())
    )
  );

-- The service-only RPC can lock a published wedding without granting extra table access.
create function public.reserve_razorpay_test_gift(
  attempt_id uuid, link_token uuid, wish_key text, gift_paise integer, guest_name text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  wedding_key uuid;
  label text;
  prior public.razorpay_test_gifts%rowtype;
begin
  if attempt_id is null or wish_key is null or wish_key !~ '^[A-Za-z0-9_-]{1,100}$'
     or gift_paise is null or gift_paise not between 100 and 999999999
     or char_length(guest_name) > 100 then
    raise exception 'Invalid test gift' using errcode = '22023';
  end if;
  if link_token is not null then
    select id into wedding_key from public.weddings
      where share_token = link_token and published for share;
    if not found then return jsonb_build_object('status','unavailable'); end if;
    select name into label from public.wishlist_items
      where wedding_id = wedding_key and item_key = wish_key and active;
  else
    label := case wish_key when 'japan' then 'Japan trip' when 'gold' then 'A little gold' when 'home' then 'Our first home' end;
    -- Do not retain guest names from the public sample.
    guest_name := null;
  end if;
  if label is null then return jsonb_build_object('status','unavailable'); end if;
  -- Serialize reservations for this invite (or the public sample).
  perform pg_advisory_xact_lock(hashtextextended('shagun-test:' || coalesce(wedding_key::text,'sample'),0));
  select * into prior from public.razorpay_test_gifts where id = attempt_id;
  if found then
    if prior.wedding_id is distinct from wedding_key or prior.item_key is distinct from wish_key
      or prior.amount_paise is distinct from gift_paise or prior.display_name is distinct from guest_name then
      return jsonb_build_object('status','unavailable');
    end if;
    return jsonb_build_object('status', case when prior.order_id is null then 'starting' else 'existing' end, 'orderId',prior.order_id);
  end if;
  if (select count(*) from public.razorpay_test_gifts
      where ((wedding_key is null and wedding_id is null) or wedding_id = wedding_key) and created_at > now() - interval '5 minutes')
      >= (case when wedding_key is null then 40 else 20 end) then
    return jsonb_build_object('status','limited');
  end if;
  insert into public.razorpay_test_gifts (id,wedding_id,item_key,wish_name,amount_paise,display_name)
    values (attempt_id,wedding_key,wish_key,label,gift_paise,guest_name);
  return jsonb_build_object('status','reserved');
end;
$$;
revoke all on function public.reserve_razorpay_test_gift(uuid,uuid,text,integer,text) from public, anon, authenticated;
grant execute on function public.reserve_razorpay_test_gift(uuid,uuid,text,integer,text) to service_role;
commit;
