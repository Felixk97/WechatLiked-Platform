-- Read-only report: candidate counts, not deletion. Run in the authorized SQL editor.
-- 90 days is an illustrative review threshold, not a retention policy.
select count(*) as total_events,
 count(*) filter(where (item->1->'state'->>'archived')::boolean) as archived_events,
 count(*) filter(where (item->1->'state'->>'archived')::boolean and item->1->'state'->>'archivedAt' is null) as archive_date_unknown,
 count(*) filter(where (item->1->'state'->>'archived')::boolean and case when item->1->'state'->>'archivedAt' ~ '^[0-9]{1,14}$' then to_timestamp((item->1->'state'->>'archivedAt')::double precision/1000)<now()-interval '90 days' else false end) as older_than_90_days
from lifecare_private.tally_snapshot cross join lateral jsonb_array_elements(state->'events') as x(item);
