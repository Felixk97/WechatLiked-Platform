-- Run ONLY on a disposable test database. All changes rolled back.
begin;
do $$
declare a jsonb; b jsonb; r uuid:=gen_random_uuid(); initial jsonb:='{"apps":[],"settings":{},"history":[]}'; newer jsonb:='{"apps":[{"id":"synthetic"}],"settings":{},"history":[]}';
begin
 if exists(select 1 from lifecare_private.launcher_workspace) then raise exception 'Requires unused synthetic workspace'; end if;
 if has_function_privilege('anon','public.lifecare_workspace_read_v55()','EXECUTE') or has_function_privilege('authenticated','public.lifecare_diagnostic_recent_v55()','EXECUTE') then raise exception 'Unauthorized RPC grants'; end if;
 a:=public.lifecare_workspace_init_v55(initial); b:=public.lifecare_workspace_init_v55(newer);
 if a is null or a is distinct from b then raise exception 'Initialization not idempotent'; end if;
 b:=public.lifecare_workspace_commit_v55((a->>'revision')::uuid,newer);
 if b is null or b->'state' is distinct from newer or b->>'revision'=a->>'revision' then raise exception 'Commit failed'; end if;
 if public.lifecare_workspace_commit_v55((a->>'revision')::uuid,initial) is not null then raise exception 'Stale revision accepted'; end if;
 if not public.lifecare_diagnostic_record_v55(jsonb_build_object('reference',r,'component','apps','route','unknown','status',503,'elapsedMs',1)) then raise exception 'Diagnostic write failed'; end if;
 if not exists(select 1 from jsonb_array_elements(public.lifecare_diagnostic_recent_v55()) x where x->>'reference'=r::text) then raise exception 'Diagnostic read failed'; end if;
end $$;
rollback;
