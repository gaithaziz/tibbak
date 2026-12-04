-- There is no trial: every clinic is registered as a working client (owner's decision, 2026-12-04).
-- 1. Clinics on trial, and clinics locked only because a trial ran out (past due or read-only with no payment ever
--    recorded), become active. Paid clinics that lapsed, and suspended clinics (which may be a deliberate pause), are
--    left as they are. Each change is audited like the nightly job's (ids are random v4 here: plain Postgres has no v7).
WITH old AS (
  SELECT "id", "status" FROM "clinics"
  WHERE "status" = 'trial' OR ("paid_until" IS NULL AND "status" IN ('past_due', 'read_only'))
  FOR UPDATE
), moved AS (
  UPDATE "clinics" c SET "status" = 'active', "updated_at" = now()
  FROM old WHERE c."id" = old."id"
  RETURNING c."id"
)
INSERT INTO "audit_log" ("id", "clinic_id", "actor_user_id", "actor_role", "action", "entity", "entity_id", "reason")
SELECT gen_random_uuid(), old."id", 'system', 'platform_admin', 'clinic.status', 'clinic', old."id", old."status" || ' → active (no trial)'
FROM old JOIN moved ON moved."id" = old."id";--> statement-breakpoint
-- 2. Trial end dates no longer mean anything: a clinic's period is its paid period only.
UPDATE "clinics" SET "trial_ends_at" = NULL WHERE "trial_ends_at" IS NOT NULL;--> statement-breakpoint
-- 3. The super-admin's storage count needs to tell finished uploads from abandoned ones (not patient data).
GRANT SELECT ("uploaded_at", "created_at") ON "files" TO platform_admin;
