-- Disposable empty TEST project only, after 005 and 007. Entire test rolls back.
begin;
do $$
declare a text:=gen_random_uuid()::text; b text:=gen_random_uuid()::text; fixture jsonb; v uuid; sa jsonb; sb jsonb; na jsonb; nb jsonb; full_version uuid;
begin
 if (select active from lifecare_private.tally_rel_control where singleton) then raise exception 'Already active; use a dedicated empty test project'; end if;
 if (select state from lifecare_private.tally_snapshot where singleton) is distinct from '{"users":[],"events":[],"operations":[]}'::jsonb then raise exception 'Not empty'; end if;
 select version into v from lifecare_private.tally_snapshot where singleton;
 select jsonb_build_object('users','[]'::jsonb,'operations','[]'::jsonb,'events',jsonb_agg(jsonb_build_array(e,jsonb_build_object('id',e,'owner','master','state',jsonb_build_object('v',gen_random_uuid(),'generation',gen_random_uuid(),'people',jsonb_build_array(jsonb_build_object('id','p1','name','Dummy','barcode','0001')),'got','{}'::jsonb,'ops','{}'::jsonb,'events','[]'::jsonb,'audit','[]'::jsonb,'label','Synthetic','note','','archived',false,'archivedAt',null))))) into fixture from unnest(array[a,b]) as x(e);
 if not public.lifecare_tally_commit_v46(v,fixture) then raise exception 'Fixture commit failed'; end if;
 select version into v from lifecare_private.tally_snapshot where singleton;
 if not lifecare_private.tally_rel_activate(v) then raise exception 'Activation failed';end if;
 full_version=(public.lifecare_tally_read_v51()->>'version')::uuid;
 sa=public.lifecare_tally_event_read_v52(a,repeat('a',64));sb=public.lifecare_tally_event_read_v52(b,repeat('a',64));
 na=jsonb_set(jsonb_set(sa->'state'->'events'->0->1,'{state,v}',to_jsonb(gen_random_uuid())),'{state,got,b:0001}','{"t":123,"d":"test"}'::jsonb);
 nb=jsonb_set(jsonb_set(sb->'state'->'events'->0->1,'{state,v}',to_jsonb(gen_random_uuid())),'{state,got,b:0001}','{"t":124,"d":"test"}'::jsonb);
 if not public.lifecare_tally_event_commit_v52(a,(sa->>'version')::uuid,sa->>'eventVersion',na) then raise exception 'Scoped A commit failed';end if;
 if not public.lifecare_tally_event_commit_v52(b,(sb->>'version')::uuid,sb->>'eventVersion',nb) then raise exception 'Unrelated event version wrongly invalidated';end if;
 if public.lifecare_tally_event_commit_v52(a,(sa->>'version')::uuid,sa->>'eventVersion',na) then raise exception 'Stale scoped commit accepted';end if;
 if public.lifecare_tally_commit_v51(full_version,fixture) then raise exception 'Stale global commit accepted';end if;
 if (select count(*) from lifecare_private.tally_rel_receipts where event_id in (a,b))<>2 then raise exception 'Incorrect receipt total';end if;
 if has_function_privilege('anon','public.lifecare_tally_event_read_v52(text,text)','EXECUTE') or has_function_privilege('authenticated','public.lifecare_tally_event_commit_v52(text,uuid,text,jsonb)','EXECUTE') then raise exception 'Permission leak';end if;
 raise notice 'PASS: distinct events, stale scoped/global commit rejection, receipts and grants; rolling back';
end $$;
rollback;
