import { migrate } from "drizzle-orm/postgres-js/migrator";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, runAsTenant, type Db } from "@/server/db";
import { auditLog, clinics, patients } from "@/server/db/schema";
import { uuidv7 } from "@/server/db/uuid";
import type { RoleKey } from "@/server/permissions/matrix";
import { createPatientSchema } from "./schemas";
import {
  createPatient,
  ForbiddenError,
  listPatients,
  openPatient,
  softDeletePatient,
  updatePatient,
  type Actor,
} from "./service";

const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DATABASE_URL_MIGRATOR;

describe.skipIf(!appUrl || !ownerUrl)("patients service (real Postgres)", () => {
  let owner: Db;
  let app: Db;
  const clinicA = uuidv7();
  const clinicB = uuidv7();
  const actor = (clinicId: string, role: RoleKey): Actor => ({
    clinicId,
    userId: "user-1",
    memberId: uuidv7(),
    role,
  });
  const input = (over: Record<string, unknown> = {}) =>
    createPatientSchema.parse({
      nameAr: "مريض تجريبي",
      phone: "0791234567",
      allergies: ["بنسلين"],
      dataConsent: true,
      ...over,
    });

  beforeAll(async () => {
    owner = createDb(ownerUrl!, { max: 1 });
    app = createDb(appUrl!, { max: 2 });
    await migrate(owner, { migrationsFolder: "./drizzle" });
    await owner.insert(clinics).values([
      { id: clinicA, slug: `pa-${clinicA.slice(-8)}`, nameAr: "عيادة أ" },
      { id: clinicB, slug: `pb-${clinicB.slice(-8)}`, nameAr: "عيادة ب" },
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

  const as = <T>(clinicId: string, fn: Parameters<typeof runAsTenant<T>>[2]) =>
    runAsTenant(app, clinicId, fn);

  it("creates patients with sequential per-clinic file numbers", async () => {
    const a = actor(clinicA, "receptionist");
    const first = await as(clinicA, (tx) => createPatient(tx, a, input()));
    const second = await as(clinicA, (tx) => createPatient(tx, a, input({ phone: "0795551111" })));
    const inB = await as(clinicB, (tx) => createPatient(tx, actor(clinicB, "doctor"), input()));
    expect(first.ok && second.ok && inB.ok).toBe(true);
    const rows = await as(clinicA, (tx) => tx.select({ n: patients.fileNo }).from(patients));
    expect(rows.map((r) => r.n).sort()).toEqual([1, 2]);
    const rowsB = await as(clinicB, (tx) => tx.select({ n: patients.fileNo }).from(patients));
    expect(rowsB.map((r) => r.n)).toEqual([1]);
  });

  it("catches a duplicate phone, also typed with Arabic-Indic digits and +962", async () => {
    const a = actor(clinicA, "receptionist");
    const res = await as(clinicA, (tx) => createPatient(tx, a, input({ phone: "٠٧٩١٢٣٤٥٦٧" })));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toBe("duplicate");
    const res2 = await as(clinicA, (tx) => createPatient(tx, a, input({ phone: "+962 79 123 4567" })));
    expect(res2.ok).toBe(false);
  });

  it("assigns unique file numbers under concurrent creates", async () => {
    const a = actor(clinicB, "receptionist");
    const results = await Promise.all(
      [1, 2, 3, 4].map((i) => as(clinicB, (tx) => createPatient(tx, a, input({ phone: `079700000${i}` })))),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    const rows = await as(clinicB, (tx) => tx.select({ n: patients.fileNo }).from(patients));
    expect(new Set(rows.map((r) => r.n)).size).toBe(rows.length);
  });

  it("searches by name and by phone (last 9 digits), newest first", async () => {
    const a = actor(clinicA, "doctor");
    await as(clinicA, (tx) => createPatient(tx, a, input({ nameAr: "ليلى الحسن", phone: "0786000111" })));
    const byName = await as(clinicA, (tx) => listPatients(tx, a, { q: "ليلى" }));
    expect(byName.rows.map((r) => r.nameAr)).toEqual(["ليلى الحسن"]);
    const byPhone = await as(clinicA, (tx) => listPatients(tx, a, { q: "٠٧٨٦٠٠٠١١١" }));
    expect(byPhone.rows).toHaveLength(1);
    const all = await as(clinicA, (tx) => listPatients(tx, a, {}));
    expect(all.rows[0].nameAr).toBe("ليلى الحسن");
  });

  it("paginates 30 per page", async () => {
    const a = actor(clinicA, "receptionist");
    for (let i = 0; i < 31; i++) {
      await as(clinicA, (tx) =>
        createPatient(tx, a, input({ nameAr: `صفحة ${i}`, phone: `07880${String(i).padStart(5, "0")}` })),
      );
    }
    const p1 = await as(clinicA, (tx) => listPatients(tx, a, { page: 1 }));
    const p2 = await as(clinicA, (tx) => listPatients(tx, a, { page: 2 }));
    expect(p1.rows).toHaveLength(30);
    expect(p1.hasNext).toBe(true);
    expect(p2.rows.length).toBeGreaterThan(0);
  });

  it("updates details and refuses a phone that belongs to someone else", async () => {
    const a = actor(clinicA, "doctor");
    const list = await as(clinicA, (tx) => listPatients(tx, a, { q: "ليلى" }));
    const id = list.rows[0].id;
    const { dataConsent: _dc, ...rest } = input({
      nameAr: "ليلى الحسن",
      phone: "0786000111",
      allergies: ["لاتكس"],
    });
    void _dc;
    expect((await as(clinicA, (tx) => updatePatient(tx, a, id, rest))).ok).toBe(true);
    const clash = await as(clinicA, (tx) => updatePatient(tx, a, id, { ...rest, phone: "+962791234567" }));
    expect(clash.ok).toBe(false);
  });

  it("refuses roles without patients.manage (accountant) on every operation", async () => {
    const acc = actor(clinicA, "accountant");
    await expect(as(clinicA, (tx) => listPatients(tx, acc, {}))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      as(clinicA, (tx) => createPatient(tx, acc, input({ phone: "0790009999" }))),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(as(clinicA, (tx) => openPatient(tx, acc, uuidv7()))).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("lets only the owner soft-delete, and the patient disappears from lists", async () => {
    const rec = actor(clinicA, "receptionist");
    const created = await as(clinicA, (tx) =>
      createPatient(tx, rec, input({ nameAr: "للحذف", phone: "0790001234" })),
    );
    if (!created.ok) throw new Error("setup failed");
    await expect(as(clinicA, (tx) => softDeletePatient(tx, rec, created.id))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    const done = await as(clinicA, (tx) => softDeletePatient(tx, actor(clinicA, "owner"), created.id));
    expect(done).toBe(true);
    const found = await as(clinicA, (tx) => listPatients(tx, rec, { q: "للحذف" }));
    expect(found.rows).toEqual([]);
    // The row is still there (never hard-deleted).
    const raw = await owner
      .select()
      .from(patients)
      .where(sql`id = ${created.id}`);
    expect(raw[0].deletedAt).not.toBeNull();
  });

  it("isolates clinics: B can't list or open A's patients", async () => {
    const aActor = actor(clinicA, "receptionist");
    const bActor = actor(clinicB, "receptionist");
    const [aPatient] = (await as(clinicA, (tx) => listPatients(tx, aActor, {}))).rows;
    const seenByB = await as(clinicB, (tx) => listPatients(tx, bActor, { q: aPatient.nameAr }));
    expect(seenByB.rows.find((r) => r.id === aPatient.id)).toBeUndefined();
    expect(await as(clinicB, (tx) => openPatient(tx, bActor, aPatient.id))).toBeNull();
  });

  it("writes audit rows for create, view, update and delete", async () => {
    const rows = await owner
      .select()
      .from(auditLog)
      .where(sql`clinic_id = ${clinicA}`);
    const actions = new Set(rows.map((r) => r.action));
    for (const action of ["patient.create", "patient.update", "patient.delete"])
      expect(actions.has(action)).toBe(true);
    const a = actor(clinicA, "doctor");
    const [p] = (await as(clinicA, (tx) => listPatients(tx, a, {}))).rows;
    await as(clinicA, (tx) => openPatient(tx, a, p.id));
    const views = await owner
      .select()
      .from(auditLog)
      .where(sql`clinic_id = ${clinicA} and action = 'patient.view' and entity_id = ${p.id}`);
    expect(views).toHaveLength(1);
    expect(views[0]).toMatchObject({ actorRole: "doctor", patientId: p.id });
  });

  it("audits a patient view once per person per 10 minutes, then again after", async () => {
    const a = actor(clinicA, "doctor");
    const [p] = (await as(clinicA, (tx) => listPatients(tx, a, {}))).rows;
    const t0 = new Date(); // audit rows are stamped by the database clock
    const count = async () =>
      (
        await owner
          .select()
          .from(auditLog)
          .where(sql`action = 'patient.view' and entity_id = ${p.id} and actor_user_id = 'dedupe-user'`)
      ).length;
    const who = { ...a, userId: "dedupe-user" };
    await as(clinicA, (tx) => openPatient(tx, who, p.id, t0));
    await as(clinicA, (tx) => openPatient(tx, who, p.id, new Date(t0.getTime() + 60_000)));
    expect(await count()).toBe(1);
    await as(clinicA, (tx) => openPatient(tx, who, p.id, new Date(t0.getTime() + 11 * 60_000)));
    expect(await count()).toBe(2);
  });

  it("finds a patient from a partial local number typed with the leading 0, or in Arabic digits", async () => {
    const a = actor(clinicA, "receptionist");
    await as(clinicA, (tx) => createPatient(tx, a, input({ nameAr: "بحث جزئي", phone: "0773456789" })));
    for (const q of ["07734", "٠٧٧٣٤٥", "+962 77 34", "773456789"]) {
      const found = await as(clinicA, (tx) => listPatients(tx, a, { q }));
      expect(found.rows.map((r) => r.nameAr)).toContain("بحث جزئي");
    }
  });
});
