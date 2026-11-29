-- Financial records are never hard-deleted from the app.
REVOKE DELETE ON "invoices", "invoice_items", "payments", "cash_boxes" FROM app_user;
