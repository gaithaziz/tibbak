-- Super-admin access (docs/ARCHITECTURE.md › Multi-tenancy). platform_admin owns nothing, so RLS applies to it,
-- and it only gets what the console needs. app_user (clinic pages) never sees who the platform admins are.
REVOKE ALL ON "platform_admins" FROM app_user;--> statement-breakpoint
GRANT SELECT ON "platform_admins" TO platform_admin;--> statement-breakpoint
GRANT SELECT ON "users" TO platform_admin;--> statement-breakpoint
GRANT SELECT, INSERT ON "audit_log" TO platform_admin;
