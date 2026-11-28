-- Privileges for app_user (the app's runtime role). RLS decides which rows; grants decide which commands.
-- Tables created later by this (migrator) role get the same grants by default.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;--> statement-breakpoint
-- Clinics are created and removed by the platform, never by clinic staff.
REVOKE INSERT, DELETE ON clinics FROM app_user;--> statement-breakpoint
-- Audit log is append-only.
REVOKE UPDATE, DELETE ON audit_log FROM app_user;--> statement-breakpoint
-- Medical records are soft-deleted only (deleted_at). Revoke DELETE on every new medical/financial table too.
REVOKE DELETE ON patients FROM app_user;
