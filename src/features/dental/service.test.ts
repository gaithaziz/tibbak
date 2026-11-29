import { migrate } from "drizzle-orm/postgres-js/migrator";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, runAsTenant, type Db } from "@/server/db";
import { auditLog, clinics, dentalChartEntries, members, patients, users } from "@/server/db/schema";
import { uuidv7 } from "@/server/db/uuid";
import { ForbiddenError } from "@/server/permissions/errors";
import type { RoleKey } from "@/server/permissions/matrix";
import { addChartEntry, listChartEntries, type Actor } from "./service";
import { currentChart } from "./state";

const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DATABASE_URL_MIGRATOR;

describe.skipIf(!appUrl || !ownerUrl)("dental chart (real Postgres)", () => {
  let owner: Db;
  let app: Db;
  const clinicA = uuidv7();
  const clinicB = uuidv7();
  const ids = { doc: uuidv7(), asst: uuidv7(), rec: uuidv7() };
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
  const doc = actor("doc", "doctor");
  const asst = actor("asst", "assistant");
  const rec = actor("rec", "receptionist");
  const as = <T>(clinicId: string, fn: Parameters<typeof runAsTenant<T>>[2]) =>
    runAsTenant(app, clinicId, fn);
  const base = {
    patientId: patient,
    tooth: 16,
    surface: "o" as string | null,
    condition: "decay" as const,
    status: "existing" as const,
  };

  beforeAll(async () => {
    owner = createDb(ownerUrl!, { max: 1 });
    app = createDb(appUrl!, { max: 2 });
    await migrate(owner, { migrationsFolder: "./drizzle" });
    await owner.insert(clinics).values([
      { id: clinicA, slug: `dc-${clinicA.slice(-8)}`, nameAr: "أ" },
      { id: clinicB, slug: `dd-${clinicB.slice(-8)}`, nameAr: "ب" },
    ]);
    await owner
      .insert(users)
      .values(Object.entries(userIds).map(([k, id]) => ({ id, name: `م ${k}`, email: `${id}@test.test` })));
    const roles: Record<keyof typeof ids, RoleKey> = {
      doc: "doctor",
      asst: "assistant",
      rec: "receptionist",
    };
    await owner.insert(members).values(
      (Object.keys(ids) as (keyof typeof ids)[]).map((k) => ({
        id: ids[k],
        clinicId: clinicA,
        userId: userIds[k],
        role: roles[k],
        isPractitioner: k === "doc",
        status: "active" as const,
      })),
    );
    await owner.insert(patients).values({
      id: patient,
      clinicId: clinicA,
      fileNo: 1,
      nameAr: "مريض",
      phone: "+962795000001",
      phoneKey: "795000001",
    });
  });

  afterAll(async () => {
    if (!owner) return;
    const c = sql`clinic_id in (${clinicA}, ${clinicB})`;
    await owner.delete(auditLog).where(c);
    await owner.execute(sql`delete from dental_chart_entries where ${c}`);
    await owner.execute(sql`delete from patients where ${c}`);
    await owner.execute(sql`delete from members where ${c}`);
    await owner.execute(sql`delete from clinics where id in (${clinicA}, ${clinicB})`);
    await owner.delete(users).where(
      sql`id in (${sql.join(
        Object.values(userIds).map((u) => sql`${u}`),
        sql`, `,
      )})`,
    );
    await Promise.all([owner.$client.end(), app.$client.end()]);
  });

  it("doctors write, assistants read, reception has no access", async () => {
    await expect(as(clinicA, (tx) => addChartEntry(tx, asst, base))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(as(clinicA, (tx) => listChartEntries(tx, rec, patient))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect((await as(clinicA, (tx) => addChartEntry(tx, doc, base))).ok).toBe(true);
    expect(await as(clinicA, (tx) => listChartEntries(tx, asst, patient))).toHaveLength(1);
  });

  it("validates teeth, surfaces and whole-tooth-only conditions", async () => {
    expect(await as(clinicA, (tx) => addChartEntry(tx, doc, { ...base, tooth: 19 }))).toEqual({
      ok: false,
      error: "invalid",
    });
    expect(await as(clinicA, (tx) => addChartEntry(tx, doc, { ...base, surface: "x" }))).toEqual({
      ok: false,
      error: "invalid",
    });
    expect(await as(clinicA, (tx) => addChartEntry(tx, doc, { ...base, condition: "missing" }))).toEqual({
      ok: false,
      error: "invalid",
    });
    expect(
      (await as(clinicA, (tx) => addChartEntry(tx, doc, { ...base, surface: null, condition: "missing" })))
        .ok,
    ).toBe(true);
    expect(await as(clinicA, (tx) => addChartEntry(tx, doc, { ...base, patientId: uuidv7() }))).toEqual({
      ok: false,
      error: "not_found",
    });
  });

  it("the chart is the latest entry per tooth and surface, and the log is append-only", async () => {
    await as(clinicA, (tx) => addChartEntry(tx, doc, { ...base, condition: "filling", status: "done" }));
    const view = currentChart(await as(clinicA, (tx) => listChartEntries(tx, doc, patient)));
    expect(view.get(16)?.surfaces).toEqual([{ surface: "o", condition: "filling", status: "done" }]);
    await expect(as(clinicA, (tx) => tx.update(dentalChartEntries).set({ tooth: 11 }))).rejects.toThrow();
    await expect(as(clinicA, (tx) => tx.delete(dentalChartEntries))).rejects.toThrow();
    expect(await as(clinicB, (tx) => tx.select().from(dentalChartEntries))).toEqual([]);
  });
});
