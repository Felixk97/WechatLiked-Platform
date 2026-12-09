-- Additive TEST migration after 005. Does not activate relational storage.
-- Global mutations lock control exclusively; scoped scans take shared control lock
-- then exclusive event row lock. Full snapshot CAS sees every scoped mutation.
begin;
create or replace function lifecare_private.tally_rel_revision() returns uuid
language sql stable set search_path='' as $$
 select md5(c.version::text || coalesce((select jsonb_agg(jsonb_build_array(e.event_id,e.metadata->'state'->>'v') order by e.event_id)::text from lifecare_private.tally_rel_events e),''))::uuid
 from lifecare_private.tally_rel_control c where c.singleton and c.active;
$$;
create or replace function public.lifecare_tally_read_v51() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('version',lifecare_private.tally_rel_revision(),'state',lifecare_private.tally_rel_state()) from lifecare_private.tally_rel_control where singleton and active;
$$;
create or replace function public.lifecare_tally_commit_v51(expected uuid,next_state jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 perform 1 from lifecare_private.tally_rel_control where singleton and active for update;
 if not found or expected is null or lifecare_private.tally_rel_revision() is distinct from expected then return false; end if;
 perform lifecare_private.tally_rel_write(next_state);
 update lifecare_private.tally_rel_control set version=gen_random_uuid() where singleton;
 return true;
end $$;
create or replace function public.lifecare_tally_event_read_v52(target text,credential_hash text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('version',c.version,'eventVersion',e.metadata->'state'->>'v','state',jsonb_build_object(
 'users',coalesce((select jsonb_agg(jsonb_build_array(u.k,u.data)) from lifecare_private.tally_rel_users u where u.k=credential_hash),'[]'::jsonb),
 'operations','[]'::jsonb,
 'events',jsonb_build_array(jsonb_build_array(e.event_id,e.metadata || jsonb_build_object('state',(e.metadata->'state') || jsonb_build_object(
 'people',coalesce((select jsonb_agg(p.data order by p.ord) from lifecare_private.tally_rel_people p where p.event_id=target),'[]'::jsonb),
 'got',coalesce((select jsonb_object_agg(r.k,r.data) from lifecare_private.tally_rel_receipts r where r.event_id=target),'{}'::jsonb),
 'ops',coalesce((select jsonb_object_agg(o.k,o.data) from lifecare_private.tally_rel_event_ops o where o.event_id=target),'{}'::jsonb)
 )))))) from lifecare_private.tally_rel_control c cross join lifecare_private.tally_rel_events e where c.singleton and c.active and e.event_id=target;
$$;
create or replace function public.lifecare_tally_event_commit_v52(target text,expected uuid,expected_event text,next_event jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
declare cv uuid; old_meta jsonb; ns jsonb;
begin
 select version into cv from lifecare_private.tally_rel_control where singleton and active for share;
 if cv is null or cv is distinct from expected then return false; end if;
 select metadata into old_meta from lifecare_private.tally_rel_events where event_id=target for update;
 if old_meta is null or expected_event is null or old_meta->'state'->>'v' is distinct from expected_event then return false; end if;
 ns=next_event->'state';
 if next_event->>'id' is distinct from target or next_event->>'owner' is distinct from old_meta->>'owner'
 or octet_length(next_event::text)>7500000 or jsonb_typeof(ns->'people') is distinct from 'array'
 or jsonb_typeof(ns->'got') is distinct from 'object' or jsonb_typeof(ns->'ops') is distinct from 'object'
 or ns->>'v' is null or ns->>'v'=expected_event
 or (ns-'people'-'got'-'ops'-'v'-'events'-'audit') is distinct from ((old_meta->'state')-'v'-'events'-'audit')
 or ns->'people' is distinct from coalesce((select jsonb_agg(p.data order by p.ord) from lifecare_private.tally_rel_people p where p.event_id=target),'[]'::jsonb)
 then raise exception 'Invalid scoped scan mutation'; end if;
 -- A scan may add a receipt, never delete or overwrite an existing one.
 if exists(select 1 from lifecare_private.tally_rel_receipts r where r.event_id=target and (ns->'got'->r.k) is distinct from r.data) then raise exception 'Existing receipt changed'; end if;
 insert into lifecare_private.tally_rel_receipts(event_id,k,data) select target,j.key,j.value from jsonb_each(ns->'got') as j on conflict do nothing;
 delete from lifecare_private.tally_rel_event_ops o where o.event_id=target and not (ns->'ops' ? o.k);
 insert into lifecare_private.tally_rel_event_ops as o(event_id,k,data) select target,j.key,j.value from jsonb_each(ns->'ops') as j on conflict(event_id,k) do update set data=excluded.data where o.data is distinct from excluded.data;
 update lifecare_private.tally_rel_events set metadata=jsonb_set(next_event,'{state}',ns-'people'-'got'-'ops') where event_id=target;
 return true;
end $$;
revoke all on function lifecare_private.tally_rel_revision() from public,anon,authenticated,service_role;
revoke all on function public.lifecare_tally_event_read_v52(text,text),public.lifecare_tally_event_commit_v52(text,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.lifecare_tally_event_read_v52(text,text),public.lifecare_tally_event_commit_v52(text,uuid,text,jsonb) to service_role;
commit;
