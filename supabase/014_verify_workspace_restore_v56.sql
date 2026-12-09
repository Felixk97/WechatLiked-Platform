-- Disposable synthetic database only; all changes rolled back.
begin;
do $$
declare s jsonb:='{"apps":[],"settings":{},"history":[]}'; a jsonb;
begin
 if exists(select 1 from lifecare_private.launcher_workspace) then raise exception 'Requires unused workspace'; end if;
 if has_function_privilege('anon','public.lifecare_workspace_restore_empty_v56(jsonb)','EXECUTE') or has_function_privilege('authenticated','public.lifecare_workspace_restore_empty_v56(jsonb)','EXECUTE') then raise exception 'Unauthorized grant'; end if;
 a:=public.lifecare_workspace_restore_empty_v56(s);
 if a is null or a->'state' is distinct from s then raise exception 'Restore failed'; end if;
 if public.lifecare_workspace_restore_empty_v56(s) is not null then raise exception 'Overwrite accepted'; end if;
 if public.lifecare_workspace_read_v55() is distinct from a then raise exception 'Read-back failed'; end if;
end $$;
rollback;
