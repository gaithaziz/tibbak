import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, runAsTenant, type Db } from "./index";
import { auditLog, clinics, patients } from "./schema";
import { uuidv7 } from "./uuid";

/**
 * Tenant isolation, proven against a real Postgres (CLAUDE.md › Non-negotiables).
 * Needs TEST_DATABASE_URL (app_user) and TEST_DATABASE_URL_MIGRATOR (owner) — see .env.example.
 * Every new tenant table must get a case here.
 */
const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DATABASE_URL_MIGRATOR;

describe.skipIf(!appUrl || !ownerUrl)("row-level security", () => {
  let owner: Db;
  let app: Db;
  const clinicA = uuidv7();
  const clinicB = uuidv7();
  const patientA = uuidv7();
  const patientB = uuidv7();

  beforeAll(async () => {
    owner = createDb(ownerUrl!, { max: 1 });
    app = createDb(appUrl!, { max: 2 });
    await migrate(owner, { migrationsFolder: "./drizzle" });

    await owner.insert(clinics).values([
      { id: clinicA, slug: `a-${clinicA.slice(-8)}`, nameAr: "عيادة أ" },
      { id: clinicB, slug: `b-${clinicB.slice(-8)}`, nameAr: "عيادة ب" },
    ]);
    await owner.insert(patients).values([
      {
        id: patientA,
        clinicId: clinicA,
        fileNo: 1,
        nameAr: "مريض أ",
        phone: "+962791000001",
        phoneKey: "791000001",
      },
      {
        id: patientB,
        clinicId: clinicB,
        fileNo: 1,
        nameAr: "مريض ب",
        phone: "+962791000002",
        phoneKey: "791000002",
      },
    ]);
  });

  afterAll(async () => {
    if (!owner) return;
    await owner.delete(auditLog).where(sql`clinic_id in (${clinicA}, ${clinicB})`);
    await owner.delete(patients).where(sql`clinic_id in (${clinicA}, ${clinicB})`);
    await owner.delete(clinics).where(sql`id in (${clinicA}, ${clinicB})`);
    await owner.$client.end();
    await app.$client.end();
  });

  it("shows a clinic only its own patients", async () => {
    const rows = await runAsTenant(app, clinicA, (tx) => tx.select().from(patients));
    expect(rows.map((r) => r.id)).toEqual([patientA]);
  });

  it("returns nothing when no clinic is set", async () => {
    const rows = await app.select().from(patients);
    expect(rows).toEqual([]);
  });

  it("refuses to write a row into another clinic", async () => {
    await expect(
      runAsTenant(app, clinicA, (tx) =>
        tx.insert(patients).values({
          clinicId: clinicB,
          fileNo: 2,
          nameAr: "تسلل",
          phone: "+962791000003",
          phoneKey: "791000003",
        }),
      ),
    ).rejects.toThrow();
  });

  it("cannot update another clinic's patient (zero rows touched)", async () => {
    const updated = await runAsTenant(app, clinicA, (tx) =>
      tx.update(patients).set({ nameAr: "تغيير" }).where(eq(patients.id, patientB)).returning(),
    );
    expect(updated).toEqual([]);
  });

  it("cannot hard-delete patients (soft delete only)", async () => {
    await expect(
      runAsTenant(app, clinicA, (tx) => tx.delete(patients).where(eq(patients.id, patientA))),
    ).rejects.toThrow();
  });

  it("keeps the audit log append-only and per clinic", async () => {
    await runAsTenant(app, clinicA, (tx) =>
      tx
        .insert(auditLog)
        .values({ clinicId: clinicA, action: "patient.view", entity: "patient", entityId: patientA }),
    );
    const seenByB = await runAsTenant(app, clinicB, (tx) => tx.select().from(auditLog));
    expect(seenByB).toEqual([]);
    await expect(
      runAsTenant(app, clinicA, (tx) => tx.update(auditLog).set({ action: "edited" })),
    ).rejects.toThrow();
  });

  it("lets any clinic be looked up by slug but edited only by itself", async () => {
    const all = await app
      .select({ id: clinics.id })
      .from(clinics)
      .where(sql`id in (${clinicA}, ${clinicB})`);
    expect(all).toHaveLength(2);
    const changed = await runAsTenant(app, clinicA, (tx) =>
      tx.update(clinics).set({ nameAr: "تغيير" }).where(eq(clinics.id, clinicB)).returning(),
    );
    expect(changed).toEqual([]);
  });
});
