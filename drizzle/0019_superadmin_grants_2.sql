-- Resetting a person's sessions and password needs to find their rows: only the key columns, never tokens or hashes.
GRANT SELECT ("id", "user_id") ON "sessions" TO platform_admin;--> statement-breakpoint
GRANT SELECT ("id", "user_id", "provider_id") ON "accounts" TO platform_admin;
