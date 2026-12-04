import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PASSWORD_KINDS, consumeToken, peekToken } from "@/features/auth/tokens";
import { createDb, type Db } from "@/server/db";
import { authTokens, clinics, platformAdmins, supportGrants, users } from "@/server/db/schema";
import { uuidv7 } from "@/server/db/uuid";
import { issueSupportTicket, redeemSupportTicket } from "./support-entry";

const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DATABASE_URL_MIGRATOR;
const platformUrl = process.env.TEST_DATABASE_URL_PLATFORM;
const BASE = "localhost:3000";

describe.skipIf(!appUrl || !ownerUrl || !platformUrl)("super-admin support entry (real Postgres)", () => {
  let owner: Db;
  let app: Db;
  let platform: Db;
  const tag = uuidv7().slice(-8);
  const admin = { userId: uuidv7() };
  const clinicA = { id: uuidv7(), slug: `sea-${tag}` };
  const clinicB = { id: uuidv7(), slug: `seb-${tag}` };
  const now = new Date("2030-05-01T09:00:00Z");
  const ticketOf = (url: string) => url.split("#")[1];

  beforeAll(async () => {
    owner = createDb(ownerUrl!, { max: 1 });
    app = createDb(appUrl!, { max: 1 });
    platform = createDb(platformUrl!, { max: 1 });
    await migrate(owner, { migrationsFolder: "./drizzle" });
    await owner.insert(users).values({ id: admin.userId, name: "مدير", email: `se-${tag}@test.test` });
    await owner.insert(platformAdmins).values({ userId: admin.userId });
    await owner.insert(clinics).values([
      { id: clinicA.id, slug: clinicA.slug, nameAr: "أ" },
      { id: clinicB.id, slug: clinicB.slug, nameAr: "ب" },
    ]);
  });

  afterAll(async () => {
    if (!owner) return;
    await owner.execute(sql`delete from audit_log where actor_user_id = ${admin.userId}`);
    await owner.delete(supportGrants).where(eq(supportGrants.userId, admin.userId));
    await owner.delete(authTokens).where(eq(authTokens.userId, admin.userId));
    await owner.execute(sql`delete from clinics where id in (${clinicA.id}, ${clinicB.id})`);
    await owner.delete(platformAdmins).where(eq(platformAdmins.userId, admin.userId));
    await owner.delete(users).where(eq(users.id, admin.userId));
    await Promise.all([owner.$client.end(), app.$client.end(), platform.$client.end()]);
  });

  const grant = (clinicId: string, minutes = 30) =>
    owner
      .insert(supportGrants)
      .values({
        clinicId,
        userId: admin.userId,
        reason: "اختبار",
        createdAt: now,
        expiresAt: new Date(now.getTime() + minutes * 60_000),
      })
      .returning();

  it("gives no ticket without an open support grant for that clinic", async () => {
    expect(await issueSupportTicket(platform, app, admin, clinicA.id, BASE, now)).toEqual({
      ok: false,
      error: "no_grant",
    });
    expect(await issueSupportTicket(platform, app, admin, uuidv7(), BASE, now)).toEqual({
      ok: false,
      error: "not_found",
    });
  });

  it("puts the ticket in the fragment of the clinic's own address, and lets it in once", async () => {
    const [g] = await grant(clinicA.id);
    const res = await issueSupportTicket(platform, app, admin, clinicA.id, BASE, now);
    if (!res.ok) throw new Error("setup");
    expect(res.url).toMatch(
      new RegExp(`^http://${clinicA.slug}\\.localhost:3000/support/enter#[\\w-]{40,}$`),
    );
    const ticket = ticketOf(res.url);
    // Stored only as a hash.
    const stored = await owner.select().from(authTokens).where(eq(authTokens.userId, admin.userId));
    expect(JSON.stringify(stored)).not.toContain(ticket);

    const entry = await redeemSupportTicket(platform, app, ticket, clinicA.slug, now);
    expect(entry).toEqual({
      userId: admin.userId,
      clinicId: clinicA.id,
      grantId: g.id,
      expiresAt: g.expiresAt,
    });
    expect(await redeemSupportTicket(platform, app, ticket, clinicA.slug, now)).toBeNull();
  });

  it("refuses a ticket on another clinic's host (and uses it up), or after a minute", async () => {
    const one = await issueSupportTicket(platform, app, admin, clinicA.id, BASE, now);
    if (!one.ok) throw new Error("setup");
    expect(await redeemSupportTicket(platform, app, ticketOf(one.url), clinicB.slug, now)).toBeNull();
    expect(await redeemSupportTicket(platform, app, ticketOf(one.url), clinicA.slug, now)).toBeNull();

    const two = await issueSupportTicket(platform, app, admin, clinicA.id, BASE, now);
    if (!two.ok) throw new Error("setup");
    const late = new Date(now.getTime() + 61_000);
    expect(await redeemSupportTicket(platform, app, ticketOf(two.url), clinicA.slug, late)).toBeNull();
  });

  it("can never be used as a password link", async () => {
    const res = await issueSupportTicket(platform, app, admin, clinicA.id, BASE, now);
    if (!res.ok) throw new Error("setup");
    expect(await peekToken(app, ticketOf(res.url), PASSWORD_KINDS, now)).toBeNull();
    expect(await consumeToken(app, ticketOf(res.url), PASSWORD_KINDS, now)).toBeNull();
    // Still unused for its real purpose.
    expect(await redeemSupportTicket(platform, app, ticketOf(res.url), clinicA.slug, now)).not.toBeNull();
  });

  it("refuses once the grant has ended or the user is no longer a platform admin", async () => {
    const ended = await issueSupportTicket(platform, app, admin, clinicA.id, BASE, now);
    if (!ended.ok) throw new Error("setup");
    await owner.update(supportGrants).set({ endedAt: now }).where(eq(supportGrants.clinicId, clinicA.id));
    expect(await redeemSupportTicket(platform, app, ticketOf(ended.url), clinicA.slug, now)).toBeNull();

    await grant(clinicB.id);
    const demoted = await issueSupportTicket(platform, app, admin, clinicB.id, BASE, now);
    if (!demoted.ok) throw new Error("setup");
    await owner.delete(platformAdmins).where(eq(platformAdmins.userId, admin.userId));
    expect(await redeemSupportTicket(platform, app, ticketOf(demoted.url), clinicB.slug, now)).toBeNull();
    await owner.insert(platformAdmins).values({ userId: admin.userId });
  });
});
