-- Disposable database only; all test changes rolled back.
begin;
do $$
declare id text:='synthetic-'||gen_random_uuid()::text; h timestamptz:=date_trunc('hour',statement_timestamp(),'UTC')-interval '1 hour';
begin
 if has_function_privilege('anon','public.lifecare_alert_history_v62(boolean)','EXECUTE') or has_function_privilege('authenticated','public.lifecare_alert_accept_v62(text,timestamptz)','EXECUTE') or not has_function_privilege('service_role','public.lifecare_alert_status_v62(text,text)','EXECUTE') then raise exception 'Unexpected grants'; end if;
 if not public.lifecare_alert_accept_v62(id,h) or not public.lifecare_alert_accept_v62(id,h) then raise exception 'Accept failed'; end if;
 if (select count(*) from lifecare_private.alert_history where provider_id=id)<>1 then raise exception 'Duplicate provider ID';end if;
 if not public.lifecare_alert_status_v62(id,'delivered') then raise exception 'Status update failed';end if;
 if (select delivery_status from lifecare_private.alert_history where provider_id=id)<>'delivered' then raise exception 'Incorrect status';end if;
 begin perform public.lifecare_alert_status_v62(id,'private content');raise exception 'Invalid status accepted' using errcode='P0002';exception when raise_exception then null;end;
end $$;
rollback;
