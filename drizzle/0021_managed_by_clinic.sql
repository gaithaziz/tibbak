-- The platform role only ever deletes two-step rows by user; it must not read secrets or backup codes.
REVOKE SELECT ON "two_factors" FROM platform_admin;--> statement-breakpoint
GRANT SELECT ("id", "user_id") ON "two_factors" TO platform_admin;--> statement-breakpoint
-- Who may issue a one-time password lives on the account, not on one clinic's membership.
ALTER TABLE "users" ADD COLUMN "managed_by_clinic_id" uuid;--> statement-breakpoint
UPDATE "users" SET "managed_by_clinic_id" = m."clinic_id" FROM "members" m WHERE m."user_id" = "users"."id" AND m."credentials_managed";--> statement-breakpoint
ALTER TABLE "members" DROP COLUMN "credentials_managed";
