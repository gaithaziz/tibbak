-- Rooms and blocks are switched off or marked removed, never deleted.
REVOKE DELETE ON "rooms", "calendar_blocks" FROM app_user;
