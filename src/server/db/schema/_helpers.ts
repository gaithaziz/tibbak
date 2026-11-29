import { sql } from "drizzle-orm";
import { pgPolicy, pgRole, timestamp, uuid } from "drizzle-orm/pg-core";
import { uuidv7 } from "../uuid";

/**
 * The role the app connects as. It does not own the tables, so row-level security applies to it.
 * Created outside migrations (docker/postgres-init.sql locally, the Neon console in prod).
 */
export const appUser = pgRole("app_user").existing();

/**
 * The super-admin's role (src/features/admin only, docs/ARCHITECTURE.md › Multi-tenancy). Created outside
 * migrations like app_user. It gets explicit grants and policies; it never sees patient rows.
 */
export const platformAdmin = pgRole("platform_admin").existing();

/** The clinic set by withTenant() for the current transaction (NULL when unset → no rows). */
export const currentClinicId = sql`nullif(current_setting('app.clinic_id', true), '')::uuid`;

/** The platform role may read every clinic's rows of this table (what it can read is narrowed by grants). */
export const platformRead = (name: string) =>
  pgPolicy(name, { as: "permissive", to: platformAdmin, for: "select", using: sql`true` });

/** The platform role may insert rows for any clinic (used when it creates a clinic). */
export const platformInsert = (name: string) =>
  pgPolicy(name, { as: "permissive", to: platformAdmin, for: "insert", withCheck: sql`true` });

/** Standard tenant isolation: rows are visible and writable only for the current clinic. */
export const tenantIsolation = () =>
  pgPolicy("tenant_isolation", {
    as: "permissive",
    to: appUser,
    for: "all",
    using: sql`clinic_id = ${currentClinicId}`,
    withCheck: sql`clinic_id = ${currentClinicId}`,
  });

export const id = () =>
  uuid("id")
    .primaryKey()
    .$defaultFn(() => uuidv7());

export const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const deletedAt = () => timestamp("deleted_at", { withTimezone: true });
