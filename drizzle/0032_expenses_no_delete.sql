-- Expenses are a financial record: never deleted, never edited. The only change is voiding one with a reason.
REVOKE UPDATE, DELETE ON "expenses" FROM app_user;--> statement-breakpoint
GRANT UPDATE ("voided_at", "void_reason", "updated_at") ON "expenses" TO app_user;
