-- Phase 2 (manual): only run after legacy clients and rollback builds have
-- been retired. Otherwise the old client cannot save host setups.
begin;
revoke insert, update on public.host_setups from authenticated;
commit;
