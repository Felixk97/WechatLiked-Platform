-- Isolated staging only. Run after 001. No automatic migration or deletion of screening records.
begin;
create table if not exists lifecare_private.launcher_workspace (
 singleton boolean primary key default true check(singleton),
 revision uuid not null default gen_random_uuid(),
 state jsonb not null check(jsonb_typeof(state)='object' and octet_length(state::text)<=4000000)
);
create table if not exists lifecare_private.platform_diagnostics (
 reference uuid primary key,
 component text not null check(component in ('apps','status','image-ai','sync','sample-tally')),
 route text not null check(route in ('unknown','session','batches','issue-pic','access-list','renew-pic','revoke','create','transfer-owner','invite','list','details','stats','scan','upload','assign','unassign','undo','remove','attend','note','archive','restore','clear','auth-login','auth-enroll','auth-verify')),
 status integer not null check(status between 500 and 599),
 elapsed_ms integer not null check(elapsed_ms between 0 and 120000),
 recorded_at timestamptz not null default now()
);
create index if not exists platform_diagnostics_date on lifecare_private.platform_diagnostics(recorded_at);
create table if not exists lifecare_private.diagnostic_budget (
 component text primary key, slot bigint not null, hits integer not null check(hits between 1 and 100)
);
alter table lifecare_private.launcher_workspace enable row level security;
alter table lifecare_private.platform_diagnostics enable row level security;
alter table lifecare_private.diagnostic_budget enable row level security;
revoke all on table lifecare_private.launcher_workspace,lifecare_private.platform_diagnostics,lifecare_private.diagnostic_budget from public,anon,authenticated,service_role;
create or replace function public.lifecare_workspace_read_v55() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('revision',revision,'state',state) from lifecare_private.launcher_workspace where singleton;
$$;
create or replace function public.lifecare_workspace_init_v55(initial_state jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if initial_state is null or jsonb_typeof(initial_state->'apps') is distinct from 'array' or jsonb_typeof(initial_state->'settings') is distinct from 'object' or jsonb_typeof(initial_state->'history') is distinct from 'array' or jsonb_array_length(initial_state->'apps')>100 or jsonb_array_length(initial_state->'history')>50 then raise exception 'Invalid workspace'; end if;
 insert into lifecare_private.launcher_workspace(singleton,state) values(true,initial_state) on conflict(singleton) do nothing;
 return public.lifecare_workspace_read_v55();
end $$;
create or replace function public.lifecare_workspace_commit_v55(expected uuid,next_state jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if next_state is null or jsonb_typeof(next_state->'apps') is distinct from 'array' or jsonb_typeof(next_state->'settings') is distinct from 'object' or jsonb_typeof(next_state->'history') is distinct from 'array' or jsonb_array_length(next_state->'apps')>100 or jsonb_array_length(next_state->'history')>50 then raise exception 'Invalid workspace'; end if;
 update lifecare_private.launcher_workspace set state=next_state,revision=gen_random_uuid() where singleton and revision=expected returning jsonb_build_object('revision',revision,'state',state) into result;
 return result;
end $$;
create or replace function public.lifecare_diagnostic_record_v55(event jsonb) returns boolean language plpgsql security definer set search_path='' as $$
declare c text:=event->>'component'; w bigint:=floor(extract(epoch from statement_timestamp())/3600)::bigint; n integer;
begin
 if c is null or c not in ('apps','status','image-ai','sync','sample-tally') then return false; end if;
 insert into lifecare_private.diagnostic_budget as b(component,slot,hits) values(c,w,1)
 on conflict(component) do update set slot=w,hits=case when b.slot=w then b.hits+1 else 1 end where b.slot<w or (b.slot=w and b.hits<100) returning hits into n;
 if n is null then return false; end if;
 if n=1 then delete from lifecare_private.platform_diagnostics where recorded_at<now()-interval '7 days'; end if;
 insert into lifecare_private.platform_diagnostics(reference,component,route,status,elapsed_ms) values((event->>'reference')::uuid,c,event->>'route',(event->>'status')::integer,(event->>'elapsedMs')::integer) on conflict(reference) do nothing;
 return found;
end $$;
create or replace function public.lifecare_diagnostic_recent_v55() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(t) order by t.recorded_at desc),'[]'::jsonb) from (select reference,component,route,status,elapsed_ms,recorded_at from lifecare_private.platform_diagnostics where recorded_at>=now()-interval '7 days' order by recorded_at desc limit 100) t;
$$;
revoke all on function public.lifecare_workspace_read_v55(),public.lifecare_workspace_init_v55(jsonb),public.lifecare_workspace_commit_v55(uuid,jsonb),public.lifecare_diagnostic_record_v55(jsonb),public.lifecare_diagnostic_recent_v55() from public,anon,authenticated,service_role;
grant execute on function public.lifecare_workspace_read_v55(),public.lifecare_workspace_init_v55(jsonb),public.lifecare_workspace_commit_v55(uuid,jsonb),public.lifecare_diagnostic_record_v55(jsonb),public.lifecare_diagnostic_recent_v55() to service_role;
commit;
