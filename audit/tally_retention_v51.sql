-- Count only. This is NOT a deletion job or a retention policy.
-- Query currently active storage; archive timestamps missing from imported history must be reviewed manually.
with events as (
 select metadata->'state' as s from lifecare_private.tally_rel_events
 where exists(select 1 from lifecare_private.tally_rel_control where singleton and active)
 union all
 select v->1->'state' from lifecare_private.tally_snapshot cross join lateral jsonb_array_elements(state->'events') e(v)
 where not exists(select 1 from lifecare_private.tally_rel_control where singleton and active)
)
select count(*) as total_events,
 count(*) filter(where s->>'archived'='true') as archived_events,
 count(*) filter(where s->>'archived'='true' and coalesce(s->>'archivedAt','') !~ '^[0-9]{1,14}$') as archive_date_unknown,
 count(*) filter(where s->>'archived'='true' and case when s->>'archivedAt' ~ '^[0-9]{1,14}$' then to_timestamp((s->>'archivedAt')::double precision/1000)<now()-interval '90 days' else false end) as illustrative_90_day_candidates
from events;
