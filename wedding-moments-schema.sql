-- Additive. Apply after guest-link-schema.sql. Existing invites are opted out.
begin;
create schema if not exists shagun_moments_private;
revoke all on schema shagun_moments_private from public;
grant usage on schema shagun_moments_private to anon, authenticated;

create table public.wedding_moment_settings (
  host_id uuid primary key references public.weddings(host_id) on delete cascade,
  accepting boolean not null default false
);
create table public.wedding_moments (
  host_id uuid not null references public.weddings(host_id) on delete cascade,
  id uuid not null,
  created_at timestamptz not null default now(),
  guest_name text not null check (char_length(guest_name) <= 60),
  about text not null check (about in ('bride', 'groom', 'both')),
  memory text not null check (char_length(btrim(memory)) between 1 and 320),
  note text not null check (char_length(btrim(note)) between 1 and 240),
  consent boolean not null,
  display boolean not null default false check (not display or consent),
  primary key (host_id, id)
);
create index wedding_moments_recent on public.wedding_moments (host_id, created_at desc, id);
create index wedding_moments_visible on public.wedding_moments (host_id, created_at, id) where display;
alter table public.wedding_moment_settings enable row level security;
alter table public.wedding_moments enable row level security;
revoke all on public.wedding_moment_settings, public.wedding_moments from public, anon, authenticated;
grant select, insert(host_id, accepting), update(host_id, accepting) on public.wedding_moment_settings to authenticated;
grant select, update(display) on public.wedding_moments to authenticated;
create policy own_moment_settings on public.wedding_moment_settings for all to authenticated
  using (host_id = (select auth.uid())) with check (host_id = (select auth.uid()));
create policy read_own_moments on public.wedding_moments for select to authenticated
  using (host_id = (select auth.uid()));
create policy moderate_own_moments on public.wedding_moments for update to authenticated
  using (host_id = (select auth.uid())) with check (host_id = (select auth.uid()));

create function shagun_moments_private.enabled(link_token uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select from public.weddings w join public.wedding_moment_settings s using (host_id)
    where w.share_token = link_token and w.published and s.accepting
  );
$$;
create function shagun_moments_private.submit(
  link_token uuid, request_id uuid, from_name text, about_whom text,
  favorite_memory text, heartfelt_note text, projector_consent boolean
) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  owner_id uuid;
  prior public.wedding_moments%rowtype;
  guest text := btrim(coalesce(from_name, ''));
  memory_text text := btrim(favorite_memory);
  note_text text := btrim(heartfelt_note);
begin
  if request_id is null or about_whom is null or about_whom not in ('bride','groom','both')
    or projector_consent is null or char_length(guest) > 60
    or not coalesce(char_length(memory_text) between 1 and 320, false)
    or not coalesce(char_length(note_text) between 1 and 240, false)
    or memory_text !~ '[^[:space:]]' or note_text !~ '[^[:space:]]' then
    return 'invalid';
  end if;

  -- Serialize submits per wedding and enforce the cap under that lock.
  select w.host_id into owner_id from public.weddings w
    where w.share_token = link_token for update;
  if owner_id is null then return 'closed'; end if;
  select * into prior from public.wedding_moments m
    where m.host_id = owner_id and m.id = request_id;
  if found then
    if (prior.guest_name, prior.about, prior.memory, prior.note, prior.consent) =
       (guest, about_whom, memory_text, note_text, projector_consent) then
      return 'saved';
    end if;
    return 'invalid';
  end if;
  if not exists (
    select from public.weddings w join public.wedding_moment_settings s using (host_id)
    where w.host_id = owner_id and w.published and s.accepting
    for share of s
  ) then return 'closed'; end if;
  if (select count(*) from public.wedding_moments m where m.host_id = owner_id) >= 500 then
    return 'full';
  end if;
  insert into public.wedding_moments(host_id,id,guest_name,about,memory,note,consent)
    values(owner_id,request_id,guest,about_whom,memory_text,note_text,projector_consent);
  return 'saved';
end;
$$;
create function public.guest_moments_enabled(link_token uuid) returns boolean
language sql stable security invoker set search_path = ''
as $$ select shagun_moments_private.enabled(link_token); $$;
create function public.submit_wedding_moment(
  link_token uuid, request_id uuid, from_name text, about_whom text,
  favorite_memory text, heartfelt_note text, projector_consent boolean
) returns text
language sql security invoker set search_path = ''
as $$
  select shagun_moments_private.submit(
    link_token,request_id,from_name,about_whom,favorite_memory,heartfelt_note,projector_consent
  );
$$;
revoke all on function shagun_moments_private.enabled(uuid),
  shagun_moments_private.submit(uuid,uuid,text,text,text,text,boolean),
  public.guest_moments_enabled(uuid),
  public.submit_wedding_moment(uuid,uuid,text,text,text,text,boolean) from public, anon, authenticated;
grant execute on function shagun_moments_private.enabled(uuid),
  shagun_moments_private.submit(uuid,uuid,text,text,text,text,boolean),
  public.guest_moments_enabled(uuid),
  public.submit_wedding_moment(uuid,uuid,text,text,text,text,boolean) to anon, authenticated;
commit;
