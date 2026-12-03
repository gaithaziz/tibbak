import { migrate } from "drizzle-orm/postgres-js/migrator";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ForbiddenError, type Actor } from "@/features/clinical/service";
import { createDb, runAsTenant, type Db } from "@/server/db";
import {
  appointments,
  auditLog,
  branches,
  clinics,
  members,
  patients,
  prescriptionItems,
  prescriptions,
  services,
  users,
} from "@/server/db/schema";
import { uuidv7 } from "@/server/db/uuid";
import { rememberGrants } from "@/server/permissions/custom-grants";
import { DEFAULT_MATRIX, type RoleKey } from "@/server/permissions/matrix";
import { createPrescription, listPrescriptions, voidPrescription } from "./service";

const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DATABASE_URL_MIGRATOR;

describe.skipIf(!appUrl || !ownerUrl)("prescriptions (real Postgres)", () => {
  let owner: Db;
  let app: Db;
  const clinicA = uuidv7();
  const clinicB = uuidv7();
  const ids = { docA: uuidv7(), docB: uuidv7(), rec: uuidv7() };
  const userIds = Object.fromEntries(Object.keys(ids).map((k) => [k, uuidv7()])) as Record<
    keyof typeof ids,
    string
  >;
  const patient = uuidv7();
  const actor = (k: keyof typeof ids, role: RoleKey): Actor => ({
    clinicId: clinicA,
    userId: userIds[k],
    memberId: ids[k],
    role,
  });
  const docA = actor("docA", "doctor");
  const docB = actor("docB", "doctor");
  const rec = actor("rec", "receptionist");
  const as = <T>(clinicId: string, fn: Parameters<typeof runAsTenant<T>>[2]) =>
    runAsTenant(app, clinicId, fn);
  let rxId = "";

  beforeAll(async () => {
    // Doctors see every patient by default; doctor B has a clinic-made role limited to their own patients.
    rememberGrants(ids.docB, { ...DEFAULT_MATRIX.doctor, "clinical.view_edit": { level: "own" } });
    owner = createDb(ownerUrl!, { max: 1 });
    app = createDb(appUrl!, { max: 2 });
    await migrate(owner, { migrationsFolder: "./drizzle" });
    await owner.insert(clinics).values([
      { id: clinicA, slug: `rx-${clinicA.slice(-8)}`, nameAr: "أ" },
      { id: clinicB, slug: `ry-${clinicB.slice(-8)}`, nameAr: "ب" },
    ]);
    const [branch] = await owner.insert(branches).values({ clinicId: clinicA, name: "ف" }).returning();
    await owner
      .insert(users)
      .values(Object.entries(userIds).map(([k, id]) => ({ id, name: `م ${k}`, email: `${id}@test.test` })));
    const roles: Record<keyof typeof ids, RoleKey> = { docA: "doctor", docB: "doctor", rec: "receptionist" };
    await owner.insert(members).values(
      (Object.keys(ids) as (keyof typeof ids)[]).map((k) => ({
        id: ids[k],
        clinicId: clinicA,
        userId: userIds[k],
        role: roles[k],
        isPractitioner: k !== "rec",
        status: "active" as const,
      })),
    );
    await owner.insert(patients).values({
      id: patient,
      clinicId: clinicA,
      fileNo: 1,
      nameAr: "مريض",
      phone: "+962797000001",
      phoneKey: "797000001",
    });
    const serviceId = uuidv7();
    await owner
      .insert(services)
      .values({ id: serviceId, clinicId: clinicA, nameAr: "فحص", durationMin: 20, priceFils: 1000 });
    await owner.insert(appointments).values({
      clinicId: clinicA,
      branchId: branch.id,
      patientId: patient,
      practitionerId: ids.docA,
      serviceId,
      startsAt: new Date("2030-01-06T06:00:00Z"),
      endsAt: new Date("2030-01-06T06:20:00Z"),
    });
  });

  afterAll(async () => {
    rememberGrants(ids.docB, null);
    if (!owner) return;
    const c = sql`clinic_id in (${clinicA}, ${clinicB})`;
    await owner.delete(auditLog).where(c);
    await owner.execute(sql`delete from prescription_items where ${c}`);
    await owner.execute(sql`delete from prescriptions where ${c}`);
    await owner.execute(sql`delete from visits where ${c}`);
    await owner.execute(sql`delete from appointments where ${c}`);
    await owner.execute(sql`delete from services where ${c}`);
    await owner.execute(sql`delete from patients where ${c}`);
    await owner.execute(sql`delete from members where ${c}`);
    await owner.execute(sql`delete from branches where ${c}`);
    await owner.execute(sql`delete from clinics where id in (${clinicA}, ${clinicB})`);
    await owner.delete(users).where(
      sql`id in (${sql.join(
        Object.values(userIds).map((u) => sql`${u}`),
        sql`, `,
      )})`,
    );
    await Promise.all([owner.$client.end(), app.$client.end()]);
  });

  it("only a doctor with access to the patient can write; reception can't read", async () => {
    const items = [{ drug: "Amoxicillin 500mg", dose: "حبة", frequency: "٣ مرات يوميًا", duration: "٧ أيام" }];
    await expect(as(clinicA, (tx) => createPrescription(tx, rec, patient, items))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(as(clinicA, (tx) => createPrescription(tx, docB, patient, items))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(as(clinicA, (tx) => listPrescriptions(tx, rec, patient))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    const res = await as(clinicA, (tx) => createPrescription(tx, docA, patient, items, "بعد الأكل"));
    expect(res.ok).toBe(true);
    if (res.ok) rxId = res.id;
  });

  it("validates items", async () => {
    expect(await as(clinicA, (tx) => createPrescription(tx, docA, patient, []))).toEqual({
      ok: false,
      error: "invalid",
    });
    expect(await as(clinicA, (tx) => createPrescription(tx, docA, patient, [{ drug: " " }]))).toEqual({
      ok: false,
      error: "invalid",
    });
    expect(
      await as(clinicA, (tx) => createPrescription(tx, docA, patient, [{ drug: "x", dose: "y".repeat(61) }])),
    ).toEqual({ ok: false, error: "invalid" });
  });

  it("lists items in order, voiding needs a reason and keeps the record, and nothing is editable or deletable", async () => {
    await as(clinicA, (tx) =>
      createPrescription(tx, docA, patient, [{ drug: "أ" }, { drug: "ب" }, { drug: "ج" }]),
    );
    const rows = await as(clinicA, (tx) => listPrescriptions(tx, docA, patient));
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.items.length === 3)?.items.map((i) => i.drug)).toEqual(["أ", "ب", "ج"]);
    expect(await as(clinicA, (tx) => voidPrescription(tx, docA, rxId, " "))).toEqual({
      ok: false,
      error: "reason_required",
    });
    expect((await as(clinicA, (tx) => voidPrescription(tx, docA, rxId, "خطأ في الجرعة"))).ok).toBe(true);
    expect(await as(clinicA, (tx) => voidPrescription(tx, docA, rxId, "مرة أخرى"))).toEqual({
      ok: false,
      error: "already_void",
    });
    expect(
      (await as(clinicA, (tx) => listPrescriptions(tx, docA, patient))).find((r) => r.id === rxId)
        ?.voidReason,
    ).toBe("خطأ في الجرعة");
    await expect(as(clinicA, (tx) => tx.update(prescriptions).set({ note: "x" }))).rejects.toThrow();
    await expect(as(clinicA, (tx) => tx.delete(prescriptions))).rejects.toThrow();
    await expect(as(clinicA, (tx) => tx.update(prescriptionItems).set({ drug: "x" }))).rejects.toThrow();
    await expect(as(clinicA, (tx) => tx.delete(prescriptionItems))).rejects.toThrow();
  });

  it("is isolated per clinic and the audit trail holds no drug names", async () => {
    expect(await as(clinicB, (tx) => tx.select().from(prescriptions))).toEqual([]);
    const events = await owner
      .select()
      .from(auditLog)
      .where(sql`clinic_id = ${clinicA} and action like 'clinical.prescription.%'`);
    expect(events.length).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(events)).not.toContain("Amoxicillin");
    const [one] = await owner.select().from(prescriptions).where(eq(prescriptions.id, rxId));
    expect(one.voidedAt).not.toBeNull();
  });
});
