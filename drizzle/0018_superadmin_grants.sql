-- What the super-admin console may do (docs/MVP-COMPLETION-PLAN.md › M1.2). Policies live in the schema;
-- grants decide which commands and, for patients and files, which columns.
GRANT SELECT, INSERT, UPDATE ON "clinics" TO platform_admin;--> statement-breakpoint
GRANT SELECT, INSERT ON "branches" TO platform_admin;--> statement-breakpoint
GRANT SELECT, INSERT ON "members" TO platform_admin;--> statement-breakpoint
-- Counts and storage totals only: no names, phones, notes or storage keys.
GRANT SELECT ("clinic_id", "deleted_at") ON "patients" TO platform_admin;--> statement-breakpoint
GRANT SELECT ("clinic_id", "size_bytes", "deleted_at") ON "files" TO platform_admin;--> statement-breakpoint
GRANT SELECT, INSERT ON "subscription_payments" TO platform_admin;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "support_grants" TO platform_admin;--> statement-breakpoint
-- Creating a clinic's owner account, one-time passwords and the two-step reset after an identity check.
GRANT INSERT, UPDATE ON "users" TO platform_admin;--> statement-breakpoint
GRANT INSERT, UPDATE ON "accounts" TO platform_admin;--> statement-breakpoint
GRANT SELECT, DELETE ON "two_factors" TO platform_admin;--> statement-breakpoint
GRANT DELETE ON "sessions" TO platform_admin;--> statement-breakpoint
-- Clinics may read their own payments and support grants, never write or delete them.
REVOKE INSERT, UPDATE, DELETE ON "subscription_payments" FROM app_user;--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON "support_grants" FROM app_user;
