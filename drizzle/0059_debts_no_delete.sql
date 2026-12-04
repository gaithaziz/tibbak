-- Debts and their payments are financial records: never deleted, amounts never edited.
-- A debt can only be cancelled; a payment can only be voided.
REVOKE UPDATE, DELETE ON "debts" FROM app_user;--> statement-breakpoint
GRANT UPDATE ("cancelled_at", "cancel_reason", "updated_at") ON "debts" TO app_user;--> statement-breakpoint
REVOKE UPDATE, DELETE ON "debt_payments" FROM app_user;--> statement-breakpoint
GRANT UPDATE ("voided_at", "void_reason", "updated_at") ON "debt_payments" TO app_user;
