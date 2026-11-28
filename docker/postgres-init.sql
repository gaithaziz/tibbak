-- Runs once when the local Postgres volume is created.
-- app_user: the role the app connects as. It owns nothing, so row-level security applies to it.
CREATE ROLE app_user LOGIN PASSWORD 'app_user_dev';

-- A separate database for automated tests (Vitest RLS tests).
CREATE DATABASE tebbak_test OWNER tebbak_migrator;
