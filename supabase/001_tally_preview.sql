-- LifeCare V46: dedicated Supabase TEST project only. No existing records imported.
-- Atomic optimistic concurrency; one bounded snapshot for the initial pilot.
begin;
create schema if not exists lifecare_private;
revoke all on schema lifecare_private from public, anon, authenticated;
create table if not exists lifecare_private.tally_snapshot (
  singleton boolean primary key default true check(singleton),
  version uuid not null default gen_random_uuid(),
  state jsonb not null check(jsonb_typeof(state) = 'object' and octet_length(state::text) <= 8000000),
  updated_at timestamptz not null default now()
);
alter table lifecare_private.tally_snapshot enable row level security;
revoke all on table lifecare_private.tally_snapshot from public, anon, authenticated, service_role;
insert into lifecare_private.tally_snapshot(singleton,state) values(true,'{"users":[],"events":[],"operations":[]}'::jsonb) on conflict(singleton) do nothing;
create or replace function public.lifecare_tally_read_v46() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('version',version,'state',state) from lifecare_private.tally_snapshot where singleton;
$$;
create or replace function public.lifecare_tally_commit_v46(expected uuid, next_state jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if next_state is null or jsonb_typeof(next_state) <> 'object' or octet_length(next_state::text)>8000000 then raise exception 'Invalid snapshot'; end if;
  update lifecare_private.tally_snapshot set state=next_state,version=gen_random_uuid(),updated_at=now() where singleton and version=expected;
  return found;
end;
$$;
revoke all on function public.lifecare_tally_read_v46() from public, anon, authenticated, service_role;
revoke all on function public.lifecare_tally_commit_v46(uuid,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.lifecare_tally_read_v46() to service_role;
grant execute on function public.lifecare_tally_commit_v46(uuid,jsonb) to service_role;
commit;
