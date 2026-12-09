-- Run only against a disposable, EMPTY dedicated test project after 005.
-- Entire exercise rolls back, including fixture rows and activation.
begin;
do $$
declare before_state jsonb; expected uuid; new_version uuid; event_id text := 'synthetic-v51'; fixture jsonb;
begin
 if (select active from lifecare_private.tally_rel_control where singleton) then raise exception 'Already active; use an empty test database'; end if;
 select state,version into before_state,expected from lifecare_private.tally_snapshot where singleton;
 if before_state is distinct from '{"users":[],"events":[],"operations":[]}'::jsonb then raise exception 'Database not empty; no changes made'; end if;
 fixture:=jsonb_build_object('users','[]'::jsonb,'operations','[]'::jsonb,'events',jsonb_build_array(jsonb_build_array(event_id,jsonb_build_object('id',event_id,'owner','master','state',jsonb_build_object('v',gen_random_uuid(),'generation',gen_random_uuid(),'people',jsonb_build_array(jsonb_build_object('id','p1','name','Synthetic','barcode','0001'),jsonb_build_object('id','p2','name','Synthetic 2','barcode','0002')),'got','{"b:0001":{"t":123,"d":"test"}}'::jsonb,'ops','{}'::jsonb,'events','[]'::jsonb,'audit','[]'::jsonb,'label','Test','note','','archived',false)))));
 if not public.lifecare_tally_commit_v46(expected,fixture) then raise exception 'Legacy commit failed'; end if;
 select version into expected from lifecare_private.tally_snapshot where singleton;
 if lifecare_private.tally_rel_activate(gen_random_uuid()) then raise exception 'Wrong version accepted'; end if;
 if not lifecare_private.tally_rel_activate(expected) then raise exception 'Activation failed'; end if;
 if public.lifecare_tally_read_v51()->'state' is distinct from fixture then raise exception 'Roundtrip mismatch'; end if;
 if public.lifecare_tally_read_v46() is not null or public.lifecare_tally_commit_v46(expected,fixture) then raise exception 'Legacy access not blocked'; end if;
 new_version:=(public.lifecare_tally_read_v51()->>'version')::uuid;
 if public.lifecare_tally_commit_v51(expected,fixture) then raise exception 'Stale commit accepted'; end if;
 fixture:=jsonb_set(fixture,'{events,0,1,state,got,b:0002}','{"t":124,"d":"test2"}');
 if not public.lifecare_tally_commit_v51(new_version,fixture) then raise exception 'Commit failed'; end if;
 if public.lifecare_tally_read_v51()->'state' is distinct from fixture then raise exception 'Updated state mismatch'; end if;
 if (select count(*) from lifecare_private.tally_rel_receipts where tally_rel_receipts.event_id='synthetic-v51') <> 2 then raise exception 'Receipt rows incorrect'; end if;
 if has_function_privilege('anon','public.lifecare_tally_read_v51()','EXECUTE') or has_function_privilege('authenticated','public.lifecare_tally_commit_v51(uuid,jsonb)','EXECUTE') or has_function_privilege('service_role','lifecare_private.tally_rel_activate(uuid)','EXECUTE') then raise exception 'Permission leak'; end if;
 raise notice 'PASS: legacy fixture, migration, exact roundtrip, stale write rejection, receipt rows, privilege checks; rolling back';
end $$;
rollback;
