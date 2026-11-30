-- An export record is never deleted; its files expire in storage.
REVOKE DELETE ON "data_exports" FROM app_user;
