import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { consumeToken, createToken } from "@/features/auth/tokens";
import { parseHost } from "@/lib/host";
import { clinicOrigin } from "@/lib/host";
import type { Db } from "@/server/db";
import { db } from "@/server/db";
import { platformDb } from "@/server/db/platform";
import { clinics, supportGrants } from "@/server/db/schema";
import { getEnv } from "@/server/env";
import { adminAudit, isPlatformAdmin } from "./access";

/**
 * Super-admin → clinic without a password (docs/ARCHITECTURE.md › Security, support access).
 *
 * Sessions stay on their own subdomain, so the admin's sign-in on admin.<base> doesn't reach <slug>.<base>. Instead:
 * 1. On the admin host (admin session with two-step login), with a support grant already open for that clinic (reason,
 *    30 minutes, audited), the console asks for a ticket: 32 random bytes, only the SHA-256 stored, single use, valid
 *    60 seconds, bound to this admin and this clinic.
 * 2. The browser opens https://<slug>.<base>/support/enter#<ticket>. The ticket is in the fragment, which browsers never
 *    send to a server, so it isn't in request logs, proxies or Referer headers; the page removes it from the address
 *    bar at once and posts it to /api/auth/support/enter on the same host.
 * 3. That endpoint uses the ticket up atomically, checks it was issued for THIS clinic's host, that the user is still a
 *    platform admin and the grant is still open, then creates a session through Better Auth itself (signed, httpOnly,
 *    host-only cookie) that expires when the grant does. It is audited as `support.enter`.
 * What the admin can do inside is unchanged: support mode is read-only (src/server/session.ts, src/server/action.ts),
 * staff see the banner, and ending the grant (or it running out) ends access even if the cookie lingers.
 */

type Writer = Pick<Db, "insert" | "update" | "select">;

/** The open grant this admin has on this clinic, if any. */
async function openGrant(platform: Writer, userId: string, clinicId: string, now: Date) {
  const [grant] = await platform
    .select({ id: supportGrants.id, expiresAt: supportGrants.expiresAt })
    .from(supportGrants)
    .where(
      and(
        eq(supportGrants.clinicId, clinicId),
        eq(supportGrants.userId, userId),
        isNull(supportGrants.endedAt),
        gt(supportGrants.expiresAt, now),
      ),
    )
    .orderBy(desc(supportGrants.createdAt))
    .limit(1);
  return grant ?? null;
}

export type SupportTicket = { ok: true; url: string } | { ok: false; error: "not_found" | "no_grant" };

/** Step 1, on the admin host. `app` writes the ticket (auth_tokens is the app's table), `platform` reads the grant. */
export async function issueSupportTicket(
  platform: Writer,
  app: Writer,
  admin: { userId: string },
  clinicId: string,
  baseDomain: string,
  now = new Date(),
): Promise<SupportTicket> {
  const [clinic] = await platform
    .select({ id: clinics.id, slug: clinics.slug })
    .from(clinics)
    .where(eq(clinics.id, clinicId));
  if (!clinic) return { ok: false, error: "not_found" };
  if (!(await openGrant(platform, admin.userId, clinic.id, now))) return { ok: false, error: "no_grant" };
  const raw = await createToken(app, { userId: admin.userId, kind: "support", clinicId: clinic.id }, now);
  return { ok: true, url: `${clinicOrigin(clinic.slug, baseDomain)}/support/enter#${raw}` };
}

/**
 * Step 3's checks. Null when the ticket is unknown, used, expired, of another kind, issued for another clinic, or
 * the user is no longer an admin or no longer has an open grant. The ticket is used up either way.
 */
export async function redeemSupportTicket(
  platform: Writer,
  app: Writer,
  raw: string,
  clinicSlug: string,
  now = new Date(),
): Promise<{ userId: string; clinicId: string; grantId: string; expiresAt: Date } | null> {
  const token = await consumeToken(app, raw, ["support"], now);
  if (!token?.clinicId) return null;
  const [clinic] = await platform
    .select({ id: clinics.id })
    .from(clinics)
    .where(and(eq(clinics.id, token.clinicId), eq(clinics.slug, clinicSlug)));
  if (!clinic) return null;
  if (!(await isPlatformAdmin(platform as Db, token.userId))) return null;
  const grant = await openGrant(platform, token.userId, clinic.id, now);
  if (!grant) return null;
  return { userId: token.userId, clinicId: clinic.id, grantId: grant.id, expiresAt: grant.expiresAt };
}

/** Step 3: POST /api/auth/support/enter on the clinic's host. */
export const supportEntry = () =>
  ({
    id: "support-entry",
    endpoints: {
      supportEnter: createAuthEndpoint(
        "/support/enter",
        { method: "POST", body: z.object({ ticket: z.string().min(20).max(100) }) },
        async (ctx) => {
          const host = ctx.request?.headers.get("host") ?? ctx.headers?.get("host");
          const target = parseHost(host, getEnv().APP_BASE_DOMAIN);
          const denied = new APIError("UNAUTHORIZED", { message: "Support link expired." });
          if (target.kind !== "clinic") throw denied;
          const platform = platformDb();
          const entry = await redeemSupportTicket(platform, db(), ctx.body.ticket, target.slug);
          if (!entry) throw denied;
          const user = await ctx.context.internalAdapter.findUserById(entry.userId);
          if (!user) throw denied;
          // A browser-session cookie whose session ends with the grant (overrideAll keeps our expiry).
          const session = await ctx.context.internalAdapter.createSession(
            user.id,
            true,
            { expiresAt: entry.expiresAt },
            true,
          );
          await setSessionCookie(ctx, { session, user }, true);
          await adminAudit(platform, {
            actorUserId: user.id,
            action: "support.enter",
            entity: "support_grant",
            entityId: entry.grantId,
            clinicId: entry.clinicId,
          });
          return ctx.json({ ok: true });
        },
      ),
    },
  }) satisfies BetterAuthPlugin;
