-- Rollback-only disposable project verification. No real users or invitations.
begin;
do $$
declare k text := repeat('9',64); i integer;
begin
 delete from lifecare_private.admin_login_windows where client_hash=k;
 for i in 1..5 loop
  if not public.lifecare_admin_attempt_v54(k) then raise exception 'Unexpected denied attempt %',i; end if;
 end loop;
 if public.lifecare_admin_attempt_v54(k) then raise exception 'Sixth attempt allowed'; end if;
 if public.lifecare_admin_attempt_v54('invalid') then raise exception 'Malformed key allowed'; end if;
 if has_function_privilege('anon','public.lifecare_admin_attempt_v54(text)','EXECUTE') or has_function_privilege('authenticated','public.lifecare_admin_attempt_v54(text)','EXECUTE') then raise exception 'Unexpected grant'; end if;
end $$;
rollback;
