-- Apply after shagun-stability-schema.sql, before releasing the matching UI.
-- A published invitation allows an exact-name check, not guest roster browsing.
begin;

create schema if not exists shagun_guest_private;
revoke all on schema shagun_guest_private from public, anon, authenticated;

create table if not exists shagun_guest_private.guest_name_limits (
  wedding_id uuid primary key references public.weddings(id) on delete cascade,
  window_start timestamptz not null,
  checks integer not null
);
alter table shagun_guest_private.guest_name_limits enable row level security;
revoke all on shagun_guest_private.guest_name_limits from public, anon, authenticated;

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

  select w.id, h.setup->'guests' into wedding_key, roster
    from public.weddings w join public.host_setups h on h.host_id = w.host_id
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

revoke all on function public.match_guest_name(uuid, text) from public, anon, authenticated;
grant execute on function public.match_guest_name(uuid, text) to anon, authenticated;
commit;
