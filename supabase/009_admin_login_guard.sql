-- Optional atomic launcher login limiter. Dedicated synthetic TEST project only.
-- Five total attempts per client in a fixed 15-minute window; successful logins count too.
begin;
create table if not exists lifecare_private.admin_login_windows (
  client_hash text primary key check(client_hash ~ '^[a-f0-9]{64}$'),
  slot bigint not null, hits integer not null check(hits between 1 and 6)
);
create index if not exists admin_login_windows_slot_idx on lifecare_private.admin_login_windows(slot);
alter table lifecare_private.admin_login_windows enable row level security;
revoke all on table lifecare_private.admin_login_windows from public, anon, authenticated, service_role;
create or replace function public.lifecare_admin_attempt_v54(client_hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare w bigint := floor(extract(epoch from statement_timestamp())/900)::bigint; n integer;
begin
  if $1 is null or $1 !~ '^[a-f0-9]{64}$' then return false; end if;
  insert into lifecare_private.admin_login_windows as t(client_hash,slot,hits) values($1,w,1)
  on conflict on constraint admin_login_windows_pkey do update set
    slot=greatest(t.slot,w),hits=case when t.slot>=w then least(t.hits+1,6) else 1 end
  returning hits into n;
  if n=1 then delete from lifecare_private.admin_login_windows as old where old.slot<w-1; end if;
  return n<=5;
end $$;
revoke all on function public.lifecare_admin_attempt_v54(text) from public, anon, authenticated, service_role;
grant execute on function public.lifecare_admin_attempt_v54(text) to service_role;
commit;
