-- Isolated preview only; apply after 011. Does not modify existing rows.
begin;
create or replace function public.lifecare_workspace_restore_empty_v56(initial_state jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if initial_state is null or jsonb_typeof(initial_state->'apps') is distinct from 'array' or jsonb_typeof(initial_state->'settings') is distinct from 'object' or jsonb_typeof(initial_state->'history') is distinct from 'array' or jsonb_array_length(initial_state->'apps')>100 or jsonb_array_length(initial_state->'history')>50 then raise exception 'Invalid workspace'; end if;
 insert into lifecare_private.launcher_workspace(singleton,state) values(true,initial_state) on conflict(singleton) do nothing returning jsonb_build_object('revision',revision,'state',state) into result;
 return result;
end $$;
revoke all on function public.lifecare_workspace_restore_empty_v56(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.lifecare_workspace_restore_empty_v56(jsonb) to service_role;
commit;
