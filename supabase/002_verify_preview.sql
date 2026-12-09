-- Run after 001 in a dedicated TEST project. Rolls back all changes.
begin;
do $$
declare s jsonb; v uuid; fresh uuid;
begin
  if has_function_privilege('anon','public.lifecare_tally_read_v46()','EXECUTE') or has_function_privilege('authenticated','public.lifecare_tally_read_v46()','EXECUTE') or has_function_privilege('anon','public.lifecare_tally_commit_v46(uuid,jsonb)','EXECUTE') or has_function_privilege('authenticated','public.lifecare_tally_commit_v46(uuid,jsonb)','EXECUTE') then raise exception 'Unexpected public RPC permission'; end if;
  if has_table_privilege('anon','lifecare_private.tally_snapshot','SELECT') or has_table_privilege('authenticated','lifecare_private.tally_snapshot','SELECT') then raise exception 'Unexpected table read permission'; end if;
  s:=public.lifecare_tally_read_v46();v:=(s->>'version')::uuid;
  if not public.lifecare_tally_commit_v46(v,s->'state') then raise exception 'CAS failed';end if;
  fresh:=(public.lifecare_tally_read_v46()->>'version')::uuid;
  if fresh=v or public.lifecare_tally_commit_v46(v,s->'state') then raise exception 'Stale write was accepted';end if;
  raise notice 'PASS: permission checks and stale version rejection';
end $$;
rollback;
