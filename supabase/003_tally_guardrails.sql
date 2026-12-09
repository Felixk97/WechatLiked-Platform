-- V48 additive migration for the dedicated V46 TEST project. Does not alter existing tally records.
begin;
create table if not exists lifecare_private.tally_rate_windows (
  bucket text primary key, minute bigint not null, hits integer not null check(hits > 0)
);
alter table lifecare_private.tally_rate_windows enable row level security;
revoke all on table lifecare_private.tally_rate_windows from public, anon, authenticated, service_role;
-- Fixed-window global cap and per-credential cap. Global cap bounds storage of unknown token hashes.
create or replace function public.lifecare_tally_rate_v48(credential_hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare m bigint := floor(extract(epoch from statement_timestamp())/60)::bigint; n integer;
begin
  if credential_hash is null or credential_hash !~ '^[a-f0-9]{64}$' then return false; end if;
  insert into lifecare_private.tally_rate_windows as w(bucket,minute,hits) values ('global',m,1)
  on conflict(bucket) do update set minute=greatest(w.minute,m),hits=case when w.minute>=m then least(w.hits+1,6001) else 1 end returning hits into n;
  if n>6000 then return false; end if;
  if n=1 then delete from lifecare_private.tally_rate_windows where bucket<>'global' and minute<m-1; end if;
  insert into lifecare_private.tally_rate_windows as w(bucket,minute,hits) values ('token:'||credential_hash,m,1)
  on conflict(bucket) do update set minute=greatest(w.minute,m),hits=case when w.minute>=m then least(w.hits+1,6001) else 1 end returning hits into n;
  return n<=240;
end $$;
revoke all on function public.lifecare_tally_rate_v48(text) from public, anon, authenticated, service_role;
grant execute on function public.lifecare_tally_rate_v48(text) to service_role;
commit;
