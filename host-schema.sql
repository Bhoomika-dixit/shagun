-- Run once in the SQL editor of the intended Supabase project.
create table if not exists public.host_setups (
  host_id uuid primary key references auth.users(id) on delete cascade,
  setup jsonb not null check (
    jsonb_typeof(setup) = 'object'
    and setup ?& array['couple', 'upi', 'guests', 'wishes']
    and jsonb_typeof(setup->'couple') = 'string'
    and jsonb_typeof(setup->'upi') = 'string'
    and jsonb_typeof(setup->'guests') = 'array'
    and jsonb_typeof(setup->'wishes') = 'array'
    and octet_length(setup::text) <= 150000
  )
);

alter table public.host_setups enable row level security;
revoke all on public.host_setups from public, anon, authenticated;
grant select, insert, update on public.host_setups to authenticated;

drop policy if exists "Hosts read their own setup" on public.host_setups;
create policy "Hosts read their own setup"
  on public.host_setups for select to authenticated
  using ((select auth.uid()) = host_id);

drop policy if exists "Hosts create their own setup" on public.host_setups;
create policy "Hosts create their own setup"
  on public.host_setups for insert to authenticated
  with check ((select auth.uid()) = host_id);

drop policy if exists "Hosts update their own setup" on public.host_setups;
create policy "Hosts update their own setup"
  on public.host_setups for update to authenticated
  using ((select auth.uid()) = host_id)
  with check ((select auth.uid()) = host_id);
