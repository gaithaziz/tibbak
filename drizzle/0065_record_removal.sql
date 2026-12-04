-- Removing an entry from a patient's record (docs/DOMAIN.md › Removing record entries) is never a real delete: the row
-- stays with deleted_at / deleted_by / delete_reason. Append-only tables may change only those columns.
GRANT UPDATE ("deleted_at", "deleted_by", "delete_reason") ON "dental_chart_entries", "tracked_measurements", "body_findings" TO app_user;--> statement-breakpoint
-- Signed notes and forms stay locked except for removal (and its updated_at).
CREATE OR REPLACE FUNCTION clinical_notes_locked() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.signed_at IS NOT NULL AND (to_jsonb(NEW) - ARRAY['deleted_at', 'deleted_by', 'delete_reason', 'updated_at'])
      IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['deleted_at', 'deleted_by', 'delete_reason', 'updated_at']) THEN
    RAISE EXCEPTION 'clinical note % is signed and locked', OLD.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION form_entries_locked() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.signed_at IS NOT NULL AND (to_jsonb(NEW) - ARRAY['deleted_at', 'deleted_by', 'delete_reason', 'updated_at'])
      IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['deleted_at', 'deleted_by', 'delete_reason', 'updated_at']) THEN
    RAISE EXCEPTION 'form entry % is signed and locked', OLD.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
