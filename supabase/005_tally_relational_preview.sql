-- V51 TEST ONLY: additive schema. Installation does not activate or move data.
-- Run after 001 and 003. Cutover is a separate owner-only transaction.
begin;
create table if not exists lifecare_private.tally_rel_control (
 singleton boolean primary key default true check(singleton),
 active boolean not null default false, version uuid not null default gen_random_uuid()
);
insert into lifecare_private.tally_rel_control(singleton) values(true) on conflict do nothing;
create table if not exists lifecare_private.tally_rel_events (
 event_id text primary key, ord bigint not null, metadata jsonb not null
);
create table if not exists lifecare_private.tally_rel_users (
 k text primary key, ord bigint not null, data jsonb not null
);
create table if not exists lifecare_private.tally_rel_operations (
 k text primary key, ord bigint not null, data jsonb not null
);
create table if not exists lifecare_private.tally_rel_people (
 event_id text not null references lifecare_private.tally_rel_events(event_id) on delete cascade,
 k text not null, ord bigint not null, data jsonb not null,
 primary key(event_id,k), check(k <> '' and k = data->>'id')
);
create index if not exists tally_rel_people_barcode on lifecare_private.tally_rel_people(event_id,(data->>'barcode'));
create table if not exists lifecare_private.tally_rel_receipts (
 event_id text not null references lifecare_private.tally_rel_events(event_id) on delete cascade,
 k text not null, data jsonb not null, primary key(event_id,k)
);
create table if not exists lifecare_private.tally_rel_event_ops (
 event_id text not null references lifecare_private.tally_rel_events(event_id) on delete cascade,
 k text not null, data jsonb not null, primary key(event_id,k)
);
alter table lifecare_private.tally_rel_control enable row level security;
revoke all on table lifecare_private.tally_rel_control from public, anon, authenticated, service_role;
alter table lifecare_private.tally_rel_events enable row level security;
revoke all on table lifecare_private.tally_rel_events from public, anon, authenticated, service_role;
alter table lifecare_private.tally_rel_users enable row level security;
revoke all on table lifecare_private.tally_rel_users from public, anon, authenticated, service_role;
alter table lifecare_private.tally_rel_operations enable row level security;
revoke all on table lifecare_private.tally_rel_operations from public, anon, authenticated, service_role;
alter table lifecare_private.tally_rel_people enable row level security;
revoke all on table lifecare_private.tally_rel_people from public, anon, authenticated, service_role;
alter table lifecare_private.tally_rel_receipts enable row level security;
revoke all on table lifecare_private.tally_rel_receipts from public, anon, authenticated, service_role;
alter table lifecare_private.tally_rel_event_ops enable row level security;
revoke all on table lifecare_private.tally_rel_event_ops from public, anon, authenticated, service_role;
-- Reassemble the unchanged V50 wire format. Order is preserved for arrays.
create or replace function lifecare_private.tally_rel_state() returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object(
 'users',coalesce((select jsonb_agg(jsonb_build_array(k,data) order by ord) from lifecare_private.tally_rel_users),'[]'::jsonb),
 'operations',coalesce((select jsonb_agg(jsonb_build_array(k,data) order by ord) from lifecare_private.tally_rel_operations),'[]'::jsonb),
 'events',coalesce((select jsonb_agg(jsonb_build_array(e.event_id,e.metadata || jsonb_build_object('state', (e.metadata->'state') || jsonb_build_object(
 'people',coalesce((select jsonb_agg(p.data order by p.ord) from lifecare_private.tally_rel_people p where p.event_id=e.event_id),'[]'::jsonb),
 'got',coalesce((select jsonb_object_agg(r.k,r.data) from lifecare_private.tally_rel_receipts r where r.event_id=e.event_id),'{}'::jsonb),
 'ops',coalesce((select jsonb_object_agg(o.k,o.data) from lifecare_private.tally_rel_event_ops o where o.event_id=e.event_id),'{}'::jsonb)
 ))) order by e.ord) from lifecare_private.tally_rel_events e),'[]'::jsonb));
$$;
-- Internal function; caller must hold control row lock. Changes are transactional.
create or replace function lifecare_private.tally_rel_write(next_state jsonb) returns void
language plpgsql set search_path='' as $$
begin
 if next_state is null or jsonb_typeof(next_state) is distinct from 'object'
 or octet_length(next_state::text)>8000000
 or jsonb_typeof(next_state->'users') is distinct from 'array'
 or jsonb_typeof(next_state->'events') is distinct from 'array'
 or jsonb_typeof(next_state->'operations') is distinct from 'array' then raise exception 'Invalid state'; end if;
 if exists(select 1 from jsonb_array_elements(next_state->'events') as a(v)
 where jsonb_typeof(v->1->'state'->'people') is distinct from 'array'
 or jsonb_typeof(v->1->'state'->'got') is distinct from 'object'
 or jsonb_typeof(v->1->'state'->'ops') is distinct from 'object'
 or v->>0 is distinct from v->1->>'id') then raise exception 'Invalid event'; end if;
 delete from lifecare_private.tally_rel_users t where not exists(select 1 from jsonb_array_elements(next_state->'users') a(v) where a.v->>0=t.k);
 insert into lifecare_private.tally_rel_users as t(k,ord,data)
 select v->>0,ord,v->1 from jsonb_array_elements(next_state->'users') with ordinality a(v,ord)
 on conflict(k) do update set ord=excluded.ord,data=excluded.data where (t.ord,t.data) is distinct from (excluded.ord,excluded.data);
 delete from lifecare_private.tally_rel_operations t where not exists(select 1 from jsonb_array_elements(next_state->'operations') a(v) where a.v->>0=t.k);
 insert into lifecare_private.tally_rel_operations as t(k,ord,data)
 select v->>0,ord,v->1 from jsonb_array_elements(next_state->'operations') with ordinality a(v,ord)
 on conflict(k) do update set ord=excluded.ord,data=excluded.data where (t.ord,t.data) is distinct from (excluded.ord,excluded.data);
 delete from lifecare_private.tally_rel_events t where not exists(select 1 from jsonb_array_elements(next_state->'events') a(v) where a.v->>0=t.event_id);
 insert into lifecare_private.tally_rel_events as t(event_id,ord,metadata)
 select v->>0,ord,jsonb_set(v->1,'{state}',(v->1->'state')-'people'-'got'-'ops') from jsonb_array_elements(next_state->'events') with ordinality a(v,ord)
 on conflict(event_id) do update set ord=excluded.ord,metadata=excluded.metadata where (t.ord,t.metadata) is distinct from (excluded.ord,excluded.metadata);
 delete from lifecare_private.tally_rel_people t where not exists(select 1 from jsonb_array_elements(next_state->'events') e(v) cross join lateral jsonb_array_elements(e.v->1->'state'->'people') with ordinality p(data,ord) where e.v->>0=t.event_id and p.data->>'id'=t.k);
 insert into lifecare_private.tally_rel_people as t(event_id,k,ord,data) select e.v->>0,p.data->>'id',p.ord,p.data from jsonb_array_elements(next_state->'events') e(v) cross join lateral jsonb_array_elements(e.v->1->'state'->'people') with ordinality p(data,ord)
 on conflict(event_id,k) do update set ord=excluded.ord,data=excluded.data where (t.ord,t.data) is distinct from (excluded.ord,excluded.data);
 delete from lifecare_private.tally_rel_receipts t where not exists(select 1 from jsonb_array_elements(next_state->'events') e(v) cross join lateral jsonb_each(e.v->1->'state'->'got') p(k,data) where e.v->>0=t.event_id and p.k=t.k);
 insert into lifecare_private.tally_rel_receipts as t(event_id,k,data) select e.v->>0,p.k,p.data from jsonb_array_elements(next_state->'events') e(v) cross join lateral jsonb_each(e.v->1->'state'->'got') p(k,data)
 on conflict(event_id,k) do update set data=excluded.data where t.data is distinct from excluded.data;
 delete from lifecare_private.tally_rel_event_ops t where not exists(select 1 from jsonb_array_elements(next_state->'events') e(v) cross join lateral jsonb_each(e.v->1->'state'->'ops') p(k,data) where e.v->>0=t.event_id and p.k=t.k);
 insert into lifecare_private.tally_rel_event_ops as t(event_id,k,data) select e.v->>0,p.k,p.data from jsonb_array_elements(next_state->'events') e(v) cross join lateral jsonb_each(e.v->1->'state'->'ops') p(k,data)
 on conflict(event_id,k) do update set data=excluded.data where t.data is distinct from excluded.data;
 -- Fail closed rather than silently dropping unknown fields, array ordering or duplicate keys.
 if lifecare_private.tally_rel_state() is distinct from next_state then raise exception 'Relational roundtrip mismatch'; end if;
end $$;
create or replace function public.lifecare_tally_read_v51() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('version',version,'state',lifecare_private.tally_rel_state()) from lifecare_private.tally_rel_control where singleton and active;
$$;
create or replace function public.lifecare_tally_commit_v51(expected uuid,next_state jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
declare current_version uuid;
begin
 select version into current_version from lifecare_private.tally_rel_control where singleton and active for update;
 if current_version is null or current_version is distinct from expected then return false; end if;
 perform lifecare_private.tally_rel_write(next_state);
 update lifecare_private.tally_rel_control set version=gen_random_uuid() where singleton;
 return true;
end $$;
-- Only the database owner can cut over. Lock legacy row before reading and switching.
create or replace function lifecare_private.tally_rel_activate(expected uuid) returns boolean
language plpgsql set search_path='' as $$
declare old_state jsonb; old_version uuid; is_active boolean;
begin
 select active into is_active from lifecare_private.tally_rel_control where singleton for update;
 if is_active is distinct from false then return false; end if;
 select state,version into old_state,old_version from lifecare_private.tally_snapshot where singleton for update;
 if old_version is null or old_version is distinct from expected then return false; end if;
 perform lifecare_private.tally_rel_write(old_state);
 update lifecare_private.tally_rel_control set active=true,version=gen_random_uuid() where singleton;
 return true;
end $$;
-- Legacy API must fail closed after cutover. Lock in the same order as activation.
create or replace function public.lifecare_tally_read_v46() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('version',s.version,'state',s.state) from lifecare_private.tally_snapshot s
 where s.singleton and not exists(select 1 from lifecare_private.tally_rel_control where singleton and active);
$$;
create or replace function public.lifecare_tally_commit_v46(expected uuid,next_state jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
declare is_active boolean;
begin
 select active into is_active from lifecare_private.tally_rel_control where singleton for update;
 if is_active is distinct from false then return false; end if;
 if next_state is null or jsonb_typeof(next_state)<>'object' or octet_length(next_state::text)>8000000 then raise exception 'Invalid snapshot'; end if;
 update lifecare_private.tally_snapshot set state=next_state,version=gen_random_uuid(),updated_at=now() where singleton and version=expected;
 return found;
end $$;
revoke all on function lifecare_private.tally_rel_state(),lifecare_private.tally_rel_write(jsonb),lifecare_private.tally_rel_activate(uuid) from public,anon,authenticated,service_role;
revoke all on function public.lifecare_tally_read_v51(),public.lifecare_tally_commit_v51(uuid,jsonb),public.lifecare_tally_read_v46(),public.lifecare_tally_commit_v46(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.lifecare_tally_read_v51(),public.lifecare_tally_commit_v51(uuid,jsonb),public.lifecare_tally_read_v46(),public.lifecare_tally_commit_v46(uuid,jsonb) to service_role;
commit;
