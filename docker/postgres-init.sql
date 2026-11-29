-- Runs once when the local Postgres volume is created.
-- app_user: the role the app connects as. It owns nothing, so row-level security applies to it.
CREATE ROLE app_user LOGIN PASSWORD 'app_user_dev';

-- platform_admin: super-admin queries only (src/features/admin). Sees clinic identity and counts, never patient rows.
CREATE ROLE platform_admin LOGIN PASSWORD 'platform_admin_dev';

-- A separate database for automated tests (Vitest RLS tests).
CREATE DATABASE tebbak_test OWNER tebbak_migrator;
