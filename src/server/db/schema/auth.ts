import { uuidv7 } from "../uuid";
import { bigint, boolean, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * Better Auth tables (platform-level, not per clinic, so no RLS). Property names must match
 * Better Auth's field names; columns are snake_case. Adapter config: src/server/auth.ts (usePlural).
 * Which clinic a user can open is decided by `members`, which is RLS-protected.
 */
const ts = (name: string) => timestamp(name, { withTimezone: true });

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  /** Set by the two-factor plugin once TOTP is verified. Required for owners (permissions/two-factor.ts). */
  twoFactorEnabled: boolean("two_factor_enabled").notNull().default(false),
  /** Set when someone else chose the password (one-time password from the platform or the owner). */
  mustChangePassword: boolean("must_change_password").notNull().default(false),
  /**
   * The clinic whose owner created this account (one-time password), who may issue a new one. Cleared when
   * the platform gives the person a role in another clinic, so no clinic can reset a shared account.
   */
  managedByClinicId: uuid("managed_by_clinic_id"),
  /** The language this person chose with the language switch ('ar' | 'en'); null until they choose. */
  locale: text("locale"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    expiresAt: ts("expires_at").notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: ts("access_token_expires_at"),
    refreshTokenExpiresAt: ts("refresh_token_expires_at"),
    scope: text("scope"),
    /** Password hash (scrypt) for providerId = "credential". */
    password: text("password"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("accounts_user_idx").on(t.userId)],
);

export const verifications = pgTable(
  "verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: ts("expires_at").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("verifications_identifier_idx").on(t.identifier)],
);

/**
 * Two-factor (TOTP) per user. Better Auth stores `secret` and `backupCodes` encrypted with
 * BETTER_AUTH_SECRET, and locks the account for 15 minutes after 10 wrong codes.
 */
export const twoFactors = pgTable(
  "two_factors",
  {
    id: text("id").primaryKey(),
    secret: text("secret").notNull(),
    backupCodes: text("backup_codes").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    verified: boolean("verified").notNull().default(true),
    failedVerificationCount: integer("failed_verification_count").notNull().default(0),
    lockedUntil: ts("locked_until"),
  },
  (t) => [index("two_factors_user_idx").on(t.userId), index("two_factors_secret_idx").on(t.secret)],
);

/** Login rate limiting stored in Postgres (no Redis). */
export const rateLimits = pgTable("rate_limits", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

/**
 * Single-use links sent by email: a staff invitation (72 hours) or a password reset (1 hour). Only the SHA-256 of the
 * secret is stored, so a copy of the database can't be used to open a link. Platform-level like the tables above;
 * `issued_clinic_id` says which clinic's address the link was issued for (used for the audit row).
 */
export const authTokens = pgTable(
  "auth_tokens",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"invite" | "reset" | "support">().notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    /** Not `clinic_id`: this is a platform table, not a tenant table (no RLS). */
    issuedClinicId: uuid("issued_clinic_id"),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("auth_tokens_user_idx").on(t.userId, t.kind)],
);
