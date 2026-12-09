-- Optional, after 011. Read-only aggregate; no participant data or outbound credentials in SQL.
begin;
create or replace function public.lifecare_diagnostic_hour_count_v57(hour_start timestamptz) returns integer
language plpgsql stable security definer set search_path='' as $$
begin
 if hour_start is null or hour_start <> date_trunc('hour',statement_timestamp(),'UTC')-interval '1 hour' then
   raise exception 'Only the previous completed UTC hour is permitted';
 end if;
 return (select count(*)::integer from lifecare_private.platform_diagnostics where recorded_at>=hour_start and recorded_at<hour_start+interval '1 hour');
end $$;
revoke all on function public.lifecare_diagnostic_hour_count_v57(timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.lifecare_diagnostic_hour_count_v57(timestamptz) to service_role;
commit;
