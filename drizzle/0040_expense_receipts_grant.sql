-- Attaching a receipt is the one edit an expense allows besides voiding it.
GRANT UPDATE ("receipt_file_id") ON "expenses" TO app_user;
