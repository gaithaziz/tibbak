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
  formEntries,
  members,
  patients,
  services,
  users,
} from "@/server/db/schema";
import { uuidv7 } from "@/server/db/uuid";
import { rememberGrants } from "@/server/permissions/custom-grants";
import { DEFAULT_MATRIX, type RoleKey } from "@/server/permissions/matrix";
import { addMeasurement, listSeries } from "@/features/measurements/service";
import { trackedMeasurements } from "@/server/db/schema";
import { amendEntry, availableTemplates, createEntry, listEntries, saveEntry, signEntry } from "./service";

const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DATABASE_URL_MIGRATOR;

describe.skipIf(!appUrl || !ownerUrl)("forms (real Postgres)", () => {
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
  let entryId = "";

  beforeAll(async () => {
    // Doctors see every patient by default; doctor B has a clinic-made role limited to their own patients.
    rememberGrants(ids.docB, { ...DEFAULT_MATRIX.doctor, "clinical.view_edit": { level: "own" } });
    owner = createDb(ownerUrl!, { max: 1 });
    app = createDb(appUrl!, { max: 2 });
    await migrate(owner, { migrationsFolder: "./drizzle" });
    await owner.insert(clinics).values([
      { id: clinicA, slug: `fa-${clinicA.slice(-8)}`, nameAr: "أ", specialtyPack: "physio" },
      { id: clinicB, slug: `fb-${clinicB.slice(-8)}`, nameAr: "ب" },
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
      phone: "+962792000001",
      phoneKey: "792000001",
    });
    const serviceId = uuidv7();
    await owner
      .insert(services)
      .values({ id: serviceId, clinicId: clinicA, nameAr: "جلسة", durationMin: 30, priceFils: 20_000 });
    // docA treats this patient ("own" scope); docB does not.
    await owner.insert(appointments).values({
      clinicId: clinicA,
      branchId: branch.id,
      patientId: patient,
      practitionerId: ids.docA,
      serviceId,
      startsAt: new Date("2030-01-06T06:00:00Z"),
      endsAt: new Date("2030-01-06T06:30:00Z"),
    });
  });

  afterAll(async () => {
    rememberGrants(ids.docB, null);
    if (!owner) return;
    const c = sql`clinic_id in (${clinicA}, ${clinicB})`;
    await owner.delete(auditLog).where(c);
    await owner.execute(sql`delete from tracked_measurements where ${c}`);
    await owner.execute(sql`delete from form_entries where ${c} and amends_entry_id is not null`);
    await owner.execute(sql`alter table form_entries disable trigger form_entries_locked`);
    await owner.execute(sql`delete from form_entries where ${c}`);
    await owner.execute(sql`alter table form_entries enable trigger form_entries_locked`);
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

  it("offers the clinic pack's templates only", async () => {
    const t = await as(clinicA, (tx) => availableTemplates(tx, clinicA));
    expect(t.map((x) => x.key)).toEqual(["physio_initial", "physio_followup", "diagnosis", "vitals"]);
    const general = await as(clinicB, (tx) => availableTemplates(tx, clinicB));
    expect(general.map((x) => x.key)).toEqual(["diagnosis", "vitals"]);
    expect(await as(clinicA, (tx) => createEntry(tx, docA, patient, "dental_history"))).toEqual({
      ok: false,
      error: "unknown_template",
    });
  });

  it("only clinical roles with access to the patient can create, and the receptionist can't even list", async () => {
    await expect(as(clinicA, (tx) => createEntry(tx, rec, patient, "vitals"))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(as(clinicA, (tx) => createEntry(tx, docB, patient, "vitals"))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(as(clinicA, (tx) => listEntries(tx, rec, patient))).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("saves a partial draft, refuses invalid values, and only the author edits", async () => {
    const created = await as(clinicA, (tx) => createEntry(tx, docA, patient, "physio_initial"));
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    entryId = created.id;
    expect((await as(clinicA, (tx) => saveEntry(tx, docA, entryId, { pain_now: 6 }))).ok).toBe(true);
    const bad = await as(clinicA, (tx) => saveEntry(tx, docA, entryId, { pain_now: 99 }));
    expect(bad).toMatchObject({ ok: false, error: "invalid" });
    await expect(as(clinicA, (tx) => saveEntry(tx, docB, entryId, { pain_now: 1 }))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    const [row] = await owner.select().from(formEntries).where(eq(formEntries.id, entryId));
    expect(row.values).toEqual({ pain_now: 6 });
  });

  it("signing needs the required fields, then locks the form in the service and in the database", async () => {
    expect(await as(clinicA, (tx) => signEntry(tx, docA, entryId))).toMatchObject({
      ok: false,
      error: "incomplete",
    });
    await as(clinicA, (tx) => saveEntry(tx, docA, entryId, { pain_now: 6, complaint: "ألم الركبة اليمنى" }));
    expect((await as(clinicA, (tx) => signEntry(tx, docA, entryId))).ok).toBe(true);
    expect(await as(clinicA, (tx) => saveEntry(tx, docA, entryId, { pain_now: 2, complaint: "x" }))).toEqual({
      ok: false,
      error: "signed",
    });
    await expect(
      owner.update(formEntries).set({ values: {} }).where(eq(formEntries.id, entryId)),
    ).rejects.toThrow();
    // The app role can't hard-delete medical records either.
    await expect(
      as(clinicA, (tx) => tx.delete(formEntries).where(eq(formEntries.id, entryId))),
    ).rejects.toThrow();
  });

  it("a correction is a new signed row that points at the original, which stays unchanged", async () => {
    expect(await as(clinicA, (tx) => amendEntry(tx, docA, entryId, { pain_now: 6 }))).toMatchObject({
      ok: false,
      error: "incomplete",
    });
    const res = await as(clinicA, (tx) =>
      amendEntry(tx, docA, entryId, { pain_now: 4, complaint: "ألم الركبة اليمنى" }),
    );
    expect(res.ok).toBe(true);
    const rows = await as(clinicA, (tx) => listEntries(tx, docA, patient));
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.id === entryId)?.values).toMatchObject({ pain_now: 6 });
    expect(rows.find((r) => r.amendsEntryId === entryId)?.values).toMatchObject({ pain_now: 4 });
  });

  it("signed forms feed tracked measurements; readings can be added by hand within range; none can be edited or deleted", async () => {
    const series = await as(clinicA, (tx) => listSeries(tx, docA, patient));
    expect(series.pain_vas?.map((p) => p.value)).toEqual([6, 4]);
    expect(
      (
        await as(clinicA, (tx) =>
          addMeasurement(tx, docA, { patientId: patient, key: "weight", value: 72.5 }),
        )
      ).ok,
    ).toBe(true);
    expect(
      await as(clinicA, (tx) => addMeasurement(tx, docA, { patientId: patient, key: "weight", value: 900 })),
    ).toEqual({ ok: false, error: "out_of_range" });
    expect(
      await as(clinicA, (tx) => addMeasurement(tx, docA, { patientId: patient, key: "bogus", value: 1 })),
    ).toEqual({ ok: false, error: "unknown_key" });
    expect(
      await as(clinicA, (tx) =>
        addMeasurement(tx, docA, { patientId: patient, key: "weight", value: 70, measuredOn: "2999-01-01" }),
      ),
    ).toEqual({ ok: false, error: "bad_date" });
    await expect(
      as(clinicA, (tx) => addMeasurement(tx, rec, { patientId: patient, key: "weight", value: 70 })),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(as(clinicA, (tx) => tx.update(trackedMeasurements).set({ value: 1 }))).rejects.toThrow();
    await expect(as(clinicA, (tx) => tx.delete(trackedMeasurements))).rejects.toThrow();
    expect(await as(clinicB, (tx) => tx.select().from(trackedMeasurements))).toEqual([]);
  });

  it("is isolated per clinic and every change is audited without values", async () => {
    expect(await as(clinicB, (tx) => tx.select().from(formEntries))).toEqual([]);
    const events = await owner
      .select()
      .from(auditLog)
      .where(sql`clinic_id = ${clinicA} and action like 'clinical.form.%'`);
    expect(events.map((e) => e.action)).toEqual(
      expect.arrayContaining([
        "clinical.form.create",
        "clinical.form.update",
        "clinical.form.sign",
        "clinical.form.amend",
      ]),
    );
    expect(JSON.stringify(events)).not.toContain("ألم الركبة");
  });
});
