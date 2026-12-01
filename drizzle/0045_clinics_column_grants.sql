-- The app may change a clinic's identity, logo, specialty pack and settings. Plan, status, paid-until, trial end, limits
-- and the address slug are the platform's to change (platform_admin has its own grants), so a bug in a clinic action
-- can never extend a subscription or lift a limit.
REVOKE UPDATE ON "clinics" FROM app_user;--> statement-breakpoint
GRANT UPDATE ("name_ar", "name_en", "brand_color", "logo_key", "settings", "specialty_pack", "updated_at") ON "clinics" TO app_user;
