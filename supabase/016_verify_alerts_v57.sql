-- Disposable project only. All synthetic records rolled back.
begin;
do $$
declare h timestamptz:=date_trunc('hour',statement_timestamp(),'UTC')-interval '1 hour'; baseline integer;
begin
 if has_function_privilege('anon','public.lifecare_diagnostic_hour_count_v57(timestamptz)','EXECUTE') or has_function_privilege('authenticated','public.lifecare_diagnostic_hour_count_v57(timestamptz)','EXECUTE') or not has_function_privilege('service_role','public.lifecare_diagnostic_hour_count_v57(timestamptz)','EXECUTE') then raise exception 'Unexpected alert RPC grants'; end if;
 baseline:=public.lifecare_diagnostic_hour_count_v57(h);
 insert into lifecare_private.platform_diagnostics(reference,component,route,status,elapsed_ms,recorded_at) values(gen_random_uuid(),'apps','unknown',503,10,h), (gen_random_uuid(),'apps','unknown',503,10,h+interval '1 hour');
 if public.lifecare_diagnostic_hour_count_v57(h)<>baseline+1 then raise exception 'Hour boundary incorrect'; end if;
 begin perform public.lifecare_diagnostic_hour_count_v57(h-interval '1 hour'); raise exception 'Old interval accepted' using errcode='P0002'; exception when raise_exception then null; end;
end $$;
rollback;
