-- Dedicated TEST project only. No changes persist.
begin;
do $$
declare i integer; h text := repeat('a',64);
begin
 if has_function_privilege('anon','public.lifecare_tally_rate_v48(text)','EXECUTE') or has_function_privilege('authenticated','public.lifecare_tally_rate_v48(text)','EXECUTE') or not has_function_privilege('service_role','public.lifecare_tally_rate_v48(text)','EXECUTE') then raise exception 'Rate RPC permission mismatch'; end if;
 delete from lifecare_private.tally_rate_windows;
 for i in 1..240 loop if not public.lifecare_tally_rate_v48(h) then raise exception 'Premature limit'; end if; end loop;
 if public.lifecare_tally_rate_v48(h) or not public.lifecare_tally_rate_v48(repeat('b',64)) then raise exception 'Token isolation failure'; end if;
 if public.lifecare_tally_rate_v48('invalid') then raise exception 'Invalid hash accepted'; end if;
 raise notice 'PASS: permissions, per-token limit and token isolation';
end $$;
rollback;
