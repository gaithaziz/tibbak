-- Creating a queue partitions pgboss.job, which only the table owner may do. Instead of giving the app
-- role DDL rights, run pg-boss's own create_queue function with its owner's rights (pinned search_path).
-- This supersedes the CREATE grant added in 0013.
REVOKE CREATE ON SCHEMA pgboss FROM app_user;--> statement-breakpoint
ALTER FUNCTION pgboss.create_queue(text, json) SECURITY DEFINER SET search_path = pgboss, pg_temp;
