import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins/two-factor";
import { supportEntry } from "@/features/admin/support-entry";
import { db } from "@/server/db";
import { accounts, rateLimits, sessions, twoFactors, users, verifications } from "@/server/db/schema";
import { CLIENT_IP_HEADER } from "@/lib/client-ip";
import { getEnv } from "@/server/env";

export const AUTH_COOKIE_PREFIX = "tebbak";

function createAuth() {
  const env = getEnv();
  const base = env.APP_BASE_DOMAIN;
  const isLocal = base.startsWith("localhost");

  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    // Every clinic has its own subdomain; accept only ours (docs/ARCHITECTURE.md › Multi-tenancy).
    baseURL: {
      allowedHosts: [base, `*.${base}`],
      protocol: isLocal ? "http" : "https",
    },
    database: drizzleAdapter(db(), {
      provider: "pg",
      usePlural: true,
      schema: { users, sessions, accounts, verifications, rateLimits, twoFactors },
    }),
    emailAndPassword: {
      enabled: true,
      // Staff accounts are created by the clinic owner or the platform, never by self sign-up.
      disableSignUp: true,
      minPasswordLength: 10,
    },
    session: {
      // A working day: reception computers are often shared.
      expiresIn: 60 * 60 * 12,
      updateAge: 60 * 60,
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      modelName: "rateLimit", // the adapter adds the plural "s" (table rate_limits)
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
      },
    },
    advanced: {
      cookiePrefix: AUTH_COOKIE_PREFIX,
      // Cookies stay on the clinic's own subdomain (no cross-subdomain sessions).
      crossSubDomainCookies: { enabled: false },
      // The visitor's address is decided by our own code and handed over in one internal header after the client's copy
      // is removed (src/features/auth/guard.ts, src/lib/client-ip.ts); the library reads nothing else.
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
    },
    telemetry: { enabled: false },
    plugins: [
      // Authenticator-app codes (free, no SMS). "Remember this computer" lasts 30 days (default).
      twoFactor({ issuer: "TebbDesk", backupCodeOptions: { amount: 10 } }),
      // Super-admin support entry into a clinic's host by a one-use ticket (src/features/admin/support-entry.ts).
      supportEntry(),
      nextCookies(), // must stay last
    ],
  });
}

let instance: ReturnType<typeof createAuth> | undefined;

/** Lazily created so `next build` doesn't need auth secrets or a database. */
export function getAuth() {
  instance ??= createAuth();
  return instance;
}
