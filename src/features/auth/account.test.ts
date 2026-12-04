import { verifyPassword } from "better-auth/crypto";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// The test must not depend on a developer's .env.local: CI has no app environment, only the test databases.
vi.mock("@/server/env", () => ({
  getEnv: () => ({ CLIENT_IP_HOPS: 1, BETTER_AUTH_SECRET: "test-secret-that-is-at-least-32-chars-long" }),
}));

import type { StaffActor } from "@/server/action";
import { createDb, runAsTenant, type Db } from "@/server/db";
import { purgeClinics } from "@/server/db/test-cleanup";
import { accounts, auditLog, authTokens, clinics, members, sessions, users } from "@/server/db/schema";
import { uuidv7 } from "@/server/db/uuid";
import { inviteMember } from "@/features/team/service";
import { prepareReset, setPasswordWithToken } from "./account-service";
import { consumeToken, createToken, PASSWORD_KINDS, peekToken, TOKEN_TTL_MS } from "./tokens";

const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DATABASE_URL_MIGRATOR;

describe.skipIf(!appUrl || !ownerUrl)("email invitations and password reset (real Postgres)", () => {
  let owner: Db;
  let app: Db;
  const clinicId = uuidv7();
  const otherClinicId = uuidv7();
  const tag = clinicId.slice(-8);
  const staffId = uuidv7();
  const outsiderId = uuidv7();
  const ownerUserId = uuidv7();
  let asOwner: StaffActor;
  const run = Date.now().toString(36);

  beforeAll(async () => {
    owner = createDb(ownerUrl!, { max: 1 });
    app = createDb(appUrl!, { max: 2 });
    await migrate(owner, { migrationsFolder: "./drizzle" });
    await owner.insert(clinics).values([
      { id: clinicId, slug: `acct-${tag}`, nameAr: "عيادة", plan: "basic" },
      { id: otherClinicId, slug: `acct2-${tag}`, nameAr: "عيادة أخرى", plan: "basic" },
    ]);
    await owner.insert(users).values([
      { id: ownerUserId, name: "المالك", email: `owner-${tag}@test.test` },
      { id: staffId, name: "موظف", email: `staff-${tag}@test.test`, mustChangePassword: true },
      { id: outsiderId, name: "خارجي", email: `out-${tag}@test.test` },
    ]);
    const [o] = await owner
      .insert(members)
      .values({ clinicId, userId: ownerUserId, role: "owner", isPractitioner: false, status: "active" })
      .returning();
    await owner.insert(members).values([
      { clinicId, userId: staffId, role: "receptionist", status: "active" },
      { clinicId: otherClinicId, userId: outsiderId, role: "receptionist", status: "active" },
    ]);
    await owner.insert(accounts).values({
      id: uuidv7(),
      userId: staffId,
      accountId: staffId,
      providerId: "credential",
      password: "old-hash",
    });
    asOwner = { clinicId, userId: ownerUserId, memberId: o.id, role: "owner", discountLimitPct: null };
  });

  afterAll(async () => {
    if (!owner) return;
    await purgeClinics(owner, [clinicId, otherClinicId]);
    await owner.execute(sql`delete from rate_limits where key like 'auth:%'`);
    const mine = await owner.execute<{ id: string }>(
      sql`select id from users where email like ${"%-" + tag + "@test.test"} or email like ${"%" + run + "%@test.test"}`,
    );
    for (const u of mine) {
      await owner.delete(accounts).where(eq(accounts.userId, u.id));
      await owner.delete(users).where(eq(users.id, u.id));
    }
    await Promise.all([owner.$client.end(), app.$client.end()]);
  });

  describe("links", () => {
    it("works once, only until it expires, and a newer link replaces an older one", async () => {
      const now = new Date();
      const first = await createToken(app, { userId: staffId, kind: "reset", clinicId }, now);
      expect(await peekToken(app, first, PASSWORD_KINDS, now)).toMatchObject({
        kind: "reset",
        userId: staffId,
        clinicId,
      });
      const second = await createToken(app, { userId: staffId, kind: "reset", clinicId }, now);
      expect(await peekToken(app, first, PASSWORD_KINDS, now)).toBeNull();
      const late = new Date(now.getTime() + TOKEN_TTL_MS.reset + 1000);
      expect(await consumeToken(app, second, PASSWORD_KINDS, late)).toBeNull();
      expect(await consumeToken(app, second, PASSWORD_KINDS, now)).toMatchObject({ userId: staffId });
      expect(await consumeToken(app, second, PASSWORD_KINDS, now)).toBeNull();
      expect(await peekToken(app, "short", PASSWORD_KINDS, now)).toBeNull();
      expect(await peekToken(app, "x".repeat(43), PASSWORD_KINDS, now)).toBeNull();
    });

    it("keeps only a hash: the secret is not in the database", async () => {
      const raw = await createToken(app, { userId: staffId, kind: "invite", clinicId });
      const rows = await owner.select().from(authTokens).where(eq(authTokens.userId, staffId));
      expect(rows.some((r) => r.tokenHash === raw)).toBe(false);
      expect(JSON.stringify(rows)).not.toContain(raw);
    });

    it("only one of two simultaneous uses wins", async () => {
      const raw = await createToken(app, { userId: staffId, kind: "reset", clinicId });
      const results = await Promise.all([
        consumeToken(app, raw, PASSWORD_KINDS),
        consumeToken(app, raw, PASSWORD_KINDS),
      ]);
      expect(results.filter(Boolean)).toHaveLength(1);
    });
  });

  describe("choosing a password", () => {
    it("sets it, clears 'must change', signs other sessions out, audits, and cannot be reused", async () => {
      await owner.insert(sessions).values({
        id: `s-${run}`,
        token: `t-${run}`,
        userId: staffId,
        expiresAt: new Date(Date.now() + 3_600_000),
      });
      const raw = await createToken(app, { userId: staffId, kind: "reset", clinicId });
      expect(await setPasswordWithToken(raw, "short", app)).toEqual({ ok: false, error: "weak" });
      // A weak attempt does not use the link up.
      expect(await peekToken(app, raw, PASSWORD_KINDS)).not.toBeNull();
      expect(await setPasswordWithToken(raw, "a-brand-new-password-1", app)).toEqual({ ok: true });
      const [acct] = await owner.select().from(accounts).where(eq(accounts.userId, staffId));
      expect(await verifyPassword({ hash: acct.password!, password: "a-brand-new-password-1" })).toBe(true);
      const [u] = await owner.select().from(users).where(eq(users.id, staffId));
      expect(u.mustChangePassword).toBe(false);
      expect(await owner.select().from(sessions).where(eq(sessions.userId, staffId))).toHaveLength(0);
      const log = await owner.select().from(auditLog).where(eq(auditLog.clinicId, clinicId));
      expect(log.some((l) => l.action === "member.password_reset" && l.actorUserId === staffId)).toBe(true);
      expect(await setPasswordWithToken(raw, "another-password-2", app)).toEqual({
        ok: false,
        error: "invalid_token",
      });
    });
  });

  describe("forgot password", () => {
    it("gives a link only to an active member of this clinic", async () => {
      const link = await prepareReset(clinicId, `  STAFF-${tag}@test.test `, "198.51.100.10", app);
      expect(link).toMatchObject({ to: `staff-${tag}@test.test`, name: "موظف" });
      expect(await peekToken(app, link!.token, PASSWORD_KINDS)).toMatchObject({ kind: "reset", clinicId });
      // Unknown email, and a member of ANOTHER clinic: nothing.
      expect(await prepareReset(clinicId, `nobody-${tag}@test.test`, "198.51.100.11", app)).toBeNull();
      expect(await prepareReset(clinicId, `out-${tag}@test.test`, "198.51.100.12", app)).toBeNull();
    });

    it("limits requests per email and per address", async () => {
      const email = `owner-${tag}@test.test`;
      for (let i = 0; i < 3; i++)
        expect(await prepareReset(clinicId, email, `203.0.113.${i + 1}`, app)).not.toBeNull();
      expect(await prepareReset(clinicId, email, "203.0.113.50", app)).toBeNull();
      for (let i = 0; i < 5; i++) await prepareReset(clinicId, `x${i}-${tag}@test.test`, "192.0.2.77", app);
      expect(await prepareReset(clinicId, `staff-${tag}@test.test`, "192.0.2.77", app)).toBeNull();
    });
  });

  describe("inviting by email", () => {
    it("creates the account with a password nobody knows, and the link lets the person choose their own", async () => {
      const email = `invited-${run}@test.test`;
      const res = await runAsTenant(app, clinicId, (tx) =>
        inviteMember(tx, asOwner, { name: "مدعو", email, role: "receptionist", isPractitioner: false }),
      );
      if (!res.ok) throw new Error("setup");
      expect(res).toMatchObject({ email, name: "مدعو" });
      const [u] = await owner.select().from(users).where(eq(users.email, email));
      expect(u.mustChangePassword).toBe(false);
      const m = await owner.select().from(members).where(eq(members.userId, u.id));
      expect(m[0]).toMatchObject({ clinicId, role: "receptionist", status: "active" });
      expect(await peekToken(app, res.token, PASSWORD_KINDS)).toMatchObject({
        kind: "invite",
        userId: u.id,
        clinicId,
      });
      expect(await setPasswordWithToken(res.token, "my-own-password-1", app)).toEqual({ ok: true });
      const [acct] = await owner.select().from(accounts).where(eq(accounts.userId, u.id));
      expect(await verifyPassword({ hash: acct.password!, password: "my-own-password-1" })).toBe(true);
      const log = await owner.select().from(auditLog).where(eq(auditLog.clinicId, clinicId));
      expect(log.some((l) => l.action === "member.invite_accepted")).toBe(true);
    });

    it("keeps the owner-only rule and refuses an email that already has an account", async () => {
      const asStaff: StaffActor = { ...asOwner, role: "receptionist" };
      await expect(
        runAsTenant(app, clinicId, (tx) =>
          inviteMember(tx, asStaff, {
            name: "س",
            email: `x-${run}@test.test`,
            role: "doctor",
            isPractitioner: false,
          }),
        ),
      ).rejects.toThrow();
      const dup = await runAsTenant(app, clinicId, (tx) =>
        inviteMember(tx, asOwner, {
          name: "س",
          email: `staff-${tag}@test.test`,
          role: "doctor",
          isPractitioner: false,
        }),
      );
      expect(dup).toEqual({ ok: false, error: "email_unavailable" });
    });
  });
});
