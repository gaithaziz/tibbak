-- pg-boss creates one partition table per queue (createQueue) at runtime. Let the app role do that
-- inside its own schema only; it still cannot create objects anywhere else.
GRANT CREATE ON SCHEMA pgboss TO app_user;
