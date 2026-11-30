-- A recurring bill is stopped, never deleted.
REVOKE DELETE ON "recurring_expenses" FROM app_user;--> statement-breakpoint
-- One live expense per recurring bill per month (a voided one can be recorded again).
CREATE UNIQUE INDEX "expenses_recurring_month_uq" ON "expenses" ("recurring_id", (date_trunc('month', "date"::timestamp))) WHERE "recurring_id" IS NOT NULL AND "voided_at" IS NULL;
