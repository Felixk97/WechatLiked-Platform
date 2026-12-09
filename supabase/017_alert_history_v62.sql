-- Optional after 015. Only provider IDs, UTC alert hour and allowlisted status.
begin;
create table if not exists lifecare_private.alert_history (
 provider_id text primary key check(provider_id ~ '^[A-Za-z0-9_-]{1,100}$'),
 alert_hour timestamptz not null,
 accepted_at timestamptz not null default now(),
 checked_at timestamptz,
 delivery_status text not null default 'accepted' check(delivery_status in ('accepted','sent','delivered','delivery_delayed','bounced','suppressed','failed','complained','opened','clicked','scheduled','canceled','cancelled','queued','unknown'))
);
alter table lifecare_private.alert_history enable row level security;
revoke all on table lifecare_private.alert_history from public,anon,authenticated,service_role;
create or replace function public.lifecare_alert_accept_v62(p_id text,p_hour timestamptz) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_id is null or p_id !~ '^[A-Za-z0-9_-]{1,100}$' or p_hour is null or p_hour<>date_trunc('hour',statement_timestamp(),'UTC')-interval '1 hour' then raise exception 'Invalid alert'; end if;
 delete from lifecare_private.alert_history where accepted_at<now()-interval '30 days';
 insert into lifecare_private.alert_history(provider_id,alert_hour) values(p_id,p_hour) on conflict(provider_id) do nothing;
 return true;
end $$;
create or replace function public.lifecare_alert_status_v62(p_id text,p_status text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_status is null or p_status not in ('sent','delivered','delivery_delayed','bounced','suppressed','failed','complained','opened','clicked','scheduled','canceled','cancelled','queued','unknown') then raise exception 'Invalid status'; end if;
 update lifecare_private.alert_history set delivery_status=p_status,checked_at=now() where provider_id=p_id and accepted_at>=now()-interval '30 days';return found;
end $$;
create or replace function public.lifecare_alert_history_v62(p_pending boolean default false) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(t) order by t.accepted_at desc),'[]'::jsonb) from (select provider_id,alert_hour,accepted_at,checked_at,delivery_status from lifecare_private.alert_history where accepted_at>=now()-interval '30 days' and (not p_pending or (accepted_at>=now()-interval '7 days' and delivery_status not in ('bounced','suppressed','failed','complained','canceled','cancelled','clicked','opened') and (checked_at is null or checked_at<now()-interval '1 hour'))) order by case when p_pending then coalesce(checked_at,accepted_at) else null end asc,accepted_at desc limit case when p_pending then 5 else 100 end) t;
$$;
revoke all on function public.lifecare_alert_accept_v62(text,timestamptz),public.lifecare_alert_status_v62(text,text),public.lifecare_alert_history_v62(boolean) from public,anon,authenticated,service_role;
grant execute on function public.lifecare_alert_accept_v62(text,timestamptz),public.lifecare_alert_status_v62(text,text),public.lifecare_alert_history_v62(boolean) to service_role;
commit;
