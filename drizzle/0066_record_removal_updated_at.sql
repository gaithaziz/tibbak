-- Removing an entry also bumps updated_at (Drizzle's $onUpdate), so app_user needs that column too on the tables
-- whose other columns stay locked (0065_record_removal.sql).
GRANT UPDATE ("updated_at") ON "dental_chart_entries", "tracked_measurements", "body_findings" TO app_user;
