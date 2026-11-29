-- Medical records are soft-deleted only.
REVOKE DELETE ON "visits", "clinical_notes", "files", "orders" FROM app_user;--> statement-breakpoint
-- A signed note is locked: no further changes to it (corrections are new rows that amend it). Plain PL/pgSQL.
CREATE FUNCTION clinical_notes_locked() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.signed_at IS NOT NULL THEN
    RAISE EXCEPTION 'clinical note % is signed and locked', OLD.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER clinical_notes_locked BEFORE UPDATE ON "clinical_notes"
  FOR EACH ROW EXECUTE FUNCTION clinical_notes_locked();
