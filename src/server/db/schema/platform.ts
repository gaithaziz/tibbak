import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  index,
  integer,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { id, platformAdmin, platformInsert, platformRead, tenantIsolation } from "./_helpers";
import { users } from "./auth";
import { clinics } from "./clinics";

/**
 * Who may use the super-admin console on admin.<domain>. Platform-level (no clinic), readable only by the
 * platform_admin role; app_user has no access at all (see the grants migration).
 */
export const platformAdmins = pgTable("platform_admins", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type SubscriptionMethod = "cliq" | "bank" | "cash";

/**
 * A subscription payment the platform recorded by hand (CliQ or bank transfer, PLAN §8). It extends the
 * clinic's paid_until. A clinic can read its own payments; only the platform writes them; never deleted.
 */
export const subscriptionPayments = pgTable(
  "subscription_payments",
  {
    id: id(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id),
    amountFils: bigint("amount_fils", { mode: "number" }).notNull(),
    method: text("method").$type<SubscriptionMethod>().notNull(),
    months: integer("months").notNull(),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    note: text("note"),
    recordedBy: text("recorded_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("subscription_payments_clinic_idx").on(t.clinicId, t.createdAt),
    tenantIsolation(),
    platformRead("subscription_payments_platform_read"),
    platformInsert("subscription_payments_platform_insert"),
  ],
);

/**
 * Support access (DOMAIN › Tenancy): a platform admin opens one clinic, read-only, for a limited time, with
 * a reason. Staff of the clinic see a banner while it lasts. Every grant is audited.
 */
export const SUPPORT_MODES = ["view", "edit"] as const;
export type SupportMode = (typeof SUPPORT_MODES)[number];

export const supportGrants = pgTable(
  "support_grants",
  {
    id: id(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    reason: text("reason").notNull(),
    /** view: read-only. edit: the owner's rights, every change audited as platform support. Chosen at start. */
    mode: text("mode").$type<SupportMode>().notNull().default("view"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("support_grants_clinic_idx").on(t.clinicId, t.expiresAt),
    check("support_grants_mode", sql`${t.mode} in ('view', 'edit')`),
    tenantIsolation(),
    platformRead("support_grants_platform_read"),
    platformInsert("support_grants_platform_insert"),
    pgPolicy("support_grants_platform_end", {
      as: "permissive",
      to: platformAdmin,
      for: "update",
      using: sql`true`,
      withCheck: sql`true`,
    }),
  ],
);
