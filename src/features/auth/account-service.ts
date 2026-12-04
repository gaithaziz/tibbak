import { hashPassword } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import { allow, rateKey } from "@/features/booking/rate-limit";
import { audit } from "@/server/audit";
import { db, runAsTenant, type Db } from "@/server/db";
import { accounts, clinics, sessions, users } from "@/server/db/schema";
import { uuidv7 } from "@/server/db/uuid";
import { findActiveMember } from "@/server/members";
import { consumeToken, createToken, PASSWORD_KINDS } from "./tokens";

/** Staff invitations and password reset by email (docs/MVP-COMPLETION-PLAN.md › M1.4). */

export const MIN_PASSWORD = 10;

export type SetPasswordResult = { ok: true } | { ok: false; error: "weak" | "invalid_token" };

/**
 * Uses a link up and sets the person's own password. The link is single-use and expires (tokens.ts); every other
 * session of that person is signed out; two-step login stays as it was. Audited for the clinic the link was issued for.
 */
export async function setPasswordWithToken(
  raw: string,
  password: string,
  database: Db = db(),
): Promise<SetPasswordResult> {
  if (password.length < MIN_PASSWORD || password.length > 200) return { ok: false, error: "weak" };
  const hashed = await hashPassword(password);
  const used = await database.transaction(async (tx) => {
    const token = await consumeToken(tx, raw, PASSWORD_KINDS);
    if (!token) return null;
    const updated = await tx
      .update(accounts)
      .set({ password: hashed, updatedAt: new Date() })
      .where(and(eq(accounts.userId, token.userId), eq(accounts.providerId, "credential")))
      .returning({ id: accounts.id });
    if (updated.length === 0) {
      await tx.insert(accounts).values({
        id: uuidv7(),
        userId: token.userId,
        accountId: token.userId,
        providerId: "credential",
        password: hashed,
      });
    }
    await tx
      .update(users)
      .set({ mustChangePassword: false, emailVerified: true, updatedAt: new Date() })
      .where(eq(users.id, token.userId));
    await tx.delete(sessions).where(eq(sessions.userId, token.userId));
    return token;
  });
  if (!used) return { ok: false, error: "invalid_token" };
  if (used.clinicId) {
    await runAsTenant(database, used.clinicId, async (tx) => {
      const member = await findActiveMember(tx, used.userId);
      if (!member) return;
      await audit(tx, {
        clinicId: used.clinicId!,
        actorUserId: used.userId,
        actorRole: member.role,
        action: used.kind === "invite" ? "member.invite_accepted" : "member.password_reset",
        entity: "member",
        entityId: member.id,
      });
    });
  }
  return { ok: true };
}

export type ResetLink = { to: string; name: string; token: string; clinicName: string };

/**
 * A reset link for an ACTIVE member of this clinic, or null. The caller always answers the same way whatever this
 * returns, so nobody can learn which emails have accounts. At most 3 links per email and 5 requests per address an hour.
 */
export async function prepareReset(
  clinicId: string,
  emailRaw: string,
  ip: string,
  database: Db = db(),
): Promise<ResetLink | null> {
  const email = emailRaw.trim().toLowerCase();
  if (!(await allow(database, rateKey("auth:forgot:ip", ip), 5, 3600))) return null;
  if (!(await allow(database, rateKey("auth:forgot:email", email), 3, 3600))) return null;
  const [user] = await database
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(eq(users.email, email));
  if (!user) return null;
  const member = await runAsTenant(database, clinicId, (tx) => findActiveMember(tx, user.id));
  if (!member) return null;
  const [clinic] = await database
    .select({ nameAr: clinics.nameAr, nameEn: clinics.nameEn })
    .from(clinics)
    .where(eq(clinics.id, clinicId));
  const token = await createToken(database, { userId: user.id, kind: "reset", clinicId });
  return { to: user.email, name: user.name, token, clinicName: clinic?.nameAr ?? "" };
}
