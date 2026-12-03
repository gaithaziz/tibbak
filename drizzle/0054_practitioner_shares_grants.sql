-- Doctor shares are financial history: never edited or deleted from the app (a new rate is a new row).
REVOKE UPDATE, DELETE ON "practitioner_shares" FROM app_user;
