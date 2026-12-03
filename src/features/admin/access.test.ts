import { migrate } from "drizzle-orm/postgres-js/migrator";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, runAsTenant, type Db } from "@/server/db";
import {
  appointments,
  auditLog,
  clinics,
  members,
  messages,
  patients,
  platformAdmins,
  subscriptionPayments,
  users,
} from "@/server/db/schema";
import { monthly, monthlyRecurringFils, usageByClinic } from "./reports";
import { uuidv7 } from "@/server/db/uuid";
import { adminAudit, isPlatformAdmin } from "./access";

const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DATABASE_URL_MIGRATOR;
const platformUrl = process.env.TEST_DATABASE_URL_PLATFORM;

describe.skipIf(!appUrl || !ownerUrl || !platformUrl)("platform admin role (real Postgres)", () => {
  let owner: Db;
  let app: Db;
  let platform: Db;
  const adminUser = uuidv7();
  const staffUser = uuidv7();
  const clinicId = uuidv7();

  beforeAll(async () => {
    owner = createDb(ownerUrl!, { max: 1 });
    app = createDb(appUrl!, { max: 1 });
    platform = createDb(platformUrl!, { max: 1 });
    await migrate(owner, { migrationsFolder: "./drizzle" });
    await owner.insert(users).values([
      { id: adminUser, name: "مدير", email: `${adminUser}@test.test` },
      { id: staffUser, name: "موظف", email: `${staffUser}@test.test` },
    ]);
    await owner.insert(platformAdmins).values({ userId: adminUser });
    await owner.insert(clinics).values({ id: clinicId, slug: `pa-${clinicId.slice(-8)}`, nameAr: "عيادة" });
    await owner.insert(patients).values({
      clinicId,
      fileNo: 1,
      nameAr: "مريض سري",
      phone: "+962791999001",
      phoneKey: "791999001",
    });
  });

  afterAll(async () => {
    if (!owner) return;
    await owner.execute(sql`delete from audit_log where actor_user_id in (${adminUser}, ${staffUser})`);
    await owner.delete(patients).where(sql`clinic_id = ${clinicId}`);
    await owner.delete(clinics).where(sql`id = ${clinicId}`);
    await owner.delete(platformAdmins).where(sql`user_id = ${adminUser}`);
    await owner.delete(users).where(sql`id in (${adminUser}, ${staffUser})`);
    await Promise.all([owner.$client.end(), app.$client.end(), platform.$client.end()]);
  });

  it("tells platform admins from everyone else", async () => {
    expect(await isPlatformAdmin(platform, adminUser)).toBe(true);
    expect(await isPlatformAdmin(platform, staffUser)).toBe(false);
  });

  it("the clinic app role can't even read who the platform admins are", async () => {
    await expect(app.select().from(platformAdmins)).rejects.toThrow();
    await expect(runAsTenant(app, clinicId, (tx) => tx.select().from(platformAdmins))).rejects.toThrow();
  });

  it("the platform role can count patients but never read a patient field", async () => {
    await expect(platform.select().from(patients)).rejects.toThrow(); // every column: refused
    await expect(platform.select({ name: patients.nameAr }).from(patients)).rejects.toThrow();
    await expect(platform.select({ phone: patients.phone }).from(patients)).rejects.toThrow();
    const counted = await platform
      .select({ n: sql<number>`count(*)` })
      .from(patients)
      .where(sql`${patients.clinicId} = ${clinicId} and ${patients.deletedAt} is null`);
    expect(Number(counted[0].n)).toBe(1);
    // Members are readable (seat counts, the owner of a new clinic).
    expect(Array.isArray(await platform.select({ id: members.id }).from(members).limit(1))).toBe(true);
  });

  it("reports read counts of appointments and reminders, never who, what or which patient", async () => {
    await expect(platform.select().from(appointments)).rejects.toThrow();
    await expect(platform.select({ p: appointments.patientId }).from(appointments)).rejects.toThrow();
    await expect(platform.select({ p: messages.patientId }).from(messages)).rejects.toThrow();
    await expect(platform.select({ e: messages.error }).from(messages)).rejects.toThrow();
    const usage = await usageByClinic(platform, new Date(Date.now() - 86_400_000), clinicId);
    expect(usage.get(clinicId)?.newPatients).toBe(1);
  });

  it("monthly money and recurring revenue come from recorded payments", async () => {
    const now = new Date();
    await owner
      .update(clinics)
      .set({ status: "active", paidUntil: new Date(now.getTime() + 300 * 86_400_000) })
      .where(sql`id = ${clinicId}`);
    await owner.insert(subscriptionPayments).values({
      clinicId,
      amountFils: 200_000,
      method: "cliq",
      months: 12,
      periodStart: "2026-01-01",
      periodEnd: "2026-12-31",
      recordedBy: adminUser,
    });
    const months = await monthly(platform, now);
    expect(months).toHaveLength(12);
    expect(months.at(-1)!.fils).toBeGreaterThanOrEqual(200_000);
    // A yearly payment counts as a twelfth a month (rounded to the fils).
    expect(await monthlyRecurringFils(platform, now)).toBeGreaterThanOrEqual(Math.round(200_000 / 12));
    await owner.delete(subscriptionPayments).where(sql`clinic_id = ${clinicId}`);
  });

  it("writes platform events to the audit log, which clinics can't see and nobody can edit", async () => {
    await adminAudit(platform, { actorUserId: adminUser, action: "admin.sign_in", entity: "platform" });
    const mine = await platform
      .select()
      .from(auditLog)
      .where(sql`actor_user_id = ${adminUser}`);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ clinicId: null, actorRole: "platform_admin" });
    expect(
      await runAsTenant(app, clinicId, (tx) =>
        tx
          .select()
          .from(auditLog)
          .where(sql`actor_user_id = ${adminUser}`),
      ),
    ).toEqual([]);
    await expect(
      platform
        .update(auditLog)
        .set({ action: "changed" })
        .where(sql`actor_user_id = ${adminUser}`),
    ).rejects.toThrow();
    await expect(platform.delete(auditLog).where(sql`actor_user_id = ${adminUser}`)).rejects.toThrow();
  });
});
