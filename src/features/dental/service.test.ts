import { migrate } from "drizzle-orm/postgres-js/migrator";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, runAsTenant, type Db } from "@/server/db";
import {
  auditLog,
  clinics,
  dentalChartEntries,
  dentalConditions,
  members,
  patients,
  users,
} from "@/server/db/schema";
import { uuidv7 } from "@/server/db/uuid";
import { ForbiddenError } from "@/server/permissions/errors";
import type { RoleKey } from "@/server/permissions/matrix";
import {
  addChartEntry,
  archiveCondition,
  listChartEntries,
  listConditions,
  saveCondition,
  type Actor,
} from "./service";
import { groupByTooth } from "./state";
import { removeEntry } from "@/features/records/removal";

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
  let decayId = "";
  const base = () => ({
    patientId: patient,
    tooth: "16",
    conditionId: decayId,
    status: "existing" as const,
  });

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
    await owner.execute(sql`delete from dental_conditions where ${c}`);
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

  it("starts each clinic with the old list, which doctors then edit; reception can't", async () => {
    const list = await as(clinicA, (tx) => listConditions(tx, doc));
    expect(list.map((c) => c.preset)).toEqual([
      "decay",
      "filling",
      "crown",
      "root_canal",
      "implant",
      "missing",
      "healthy",
    ]);
    // Opening it again doesn't add the starting list twice.
    expect(await as(clinicA, (tx) => listConditions(tx, asst))).toHaveLength(7);
    decayId = list[0].id;
    const veneer = await as(clinicA, (tx) => saveCondition(tx, doc, { name: " Veneer ", colour: "#aa3366" }));
    expect(veneer.ok).toBe(true);
    if (!veneer.ok) return;
    expect(await as(clinicA, (tx) => saveCondition(tx, doc, { name: "x", colour: "red" }))).toEqual({
      ok: false,
      error: "invalid",
    });
    await expect(
      as(clinicA, (tx) => saveCondition(tx, asst, { name: "x", colour: "#000000" })),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(as(clinicA, (tx) => listConditions(tx, rec))).rejects.toBeInstanceOf(ForbiddenError);
    const after = await as(clinicA, (tx) => listConditions(tx, doc));
    expect(after.at(-1)).toMatchObject({ preset: null, name: "Veneer", colour: "#AA3366" });
    // Another clinic sees only its own list.
    expect(await as(clinicB, (tx) => tx.select().from(dentalConditions))).toEqual([]);
  });

  it("doctors write, assistants read, reception has no access", async () => {
    await expect(as(clinicA, (tx) => addChartEntry(tx, rec, base()))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(as(clinicA, (tx) => listChartEntries(tx, rec, patient))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect((await as(clinicA, (tx) => addChartEntry(tx, doc, base()))).ok).toBe(true);
    expect(await as(clinicA, (tx) => listChartEntries(tx, asst, patient))).toHaveLength(1);
  });

  it("takes any tooth or area as text, and checks the condition and patient", async () => {
    const ok = await as(clinicA, (tx) =>
      addChartEntry(tx, doc, { ...base(), tooth: "  bridge   14–16 ", note: " mesial " }),
    );
    expect(ok.ok).toBe(true);
    for (const bad of [{ tooth: "  " }, { tooth: "x".repeat(41) }, { status: "nope" as "done" }])
      expect(await as(clinicA, (tx) => addChartEntry(tx, doc, { ...base(), ...bad }))).toEqual({
        ok: false,
        error: "invalid",
      });
    expect(await as(clinicA, (tx) => addChartEntry(tx, doc, { ...base(), conditionId: uuidv7() }))).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await as(clinicA, (tx) => addChartEntry(tx, doc, { ...base(), patientId: uuidv7() }))).toEqual({
      ok: false,
      error: "not_found",
    });
    const log = await as(clinicA, (tx) => listChartEntries(tx, doc, patient));
    expect(log.at(-1)).toMatchObject({ tooth: "bridge 14–16", note: "mesial", condition: "decay" });
  });

  it("keeps the condition's name and colour as written, even after it is renamed or removed", async () => {
    const [c] = (await as(clinicA, (tx) => listConditions(tx, doc))).filter((x) => x.name === "Veneer");
    await as(clinicA, (tx) => addChartEntry(tx, doc, { ...base(), tooth: "١١", conditionId: c.id }));
    await as(clinicA, (tx) =>
      saveCondition(tx, doc, { id: c.id, name: "Composite veneer", colour: "#112233" }),
    );
    await as(clinicA, (tx) => archiveCondition(tx, doc, c.id));
    expect((await as(clinicA, (tx) => listConditions(tx, doc))).some((x) => x.id === c.id)).toBe(false);
    expect(await as(clinicA, (tx) => addChartEntry(tx, doc, { ...base(), conditionId: c.id }))).toEqual({
      ok: false,
      error: "not_found",
    });
    const log = await as(clinicA, (tx) => listChartEntries(tx, doc, patient));
    expect(log.at(-1)).toMatchObject({ condition: "custom", conditionLabel: "Veneer", colour: "#AA3366" });
    // "١١" and "11" are one tooth; the newest tooth comes first.
    await as(clinicA, (tx) => addChartEntry(tx, doc, { ...base(), tooth: "11" }));
    const groups = groupByTooth(await as(clinicA, (tx) => listChartEntries(tx, doc, patient)));
    expect(groups[0]).toMatchObject({ key: "11", tooth: "11" });
    expect(groups[0].entries).toHaveLength(2);
  });

  it("the log is append-only and per clinic", async () => {
    await expect(as(clinicA, (tx) => tx.update(dentalChartEntries).set({ tooth: "11" }))).rejects.toThrow();
    await expect(as(clinicA, (tx) => tx.delete(dentalChartEntries))).rejects.toThrow();
    expect(await as(clinicB, (tx) => tx.select().from(dentalChartEntries))).toEqual([]);
  });

  it("the author removes a finding with a reason; it leaves the chart and can't be edited", async () => {
    const added = await as(clinicA, (tx) => addChartEntry(tx, doc, { ...base(), tooth: "٢٦" }));
    if (!added.ok) throw new Error("setup");
    const before = (await as(clinicA, (tx) => listChartEntries(tx, doc, patient))).length;
    expect(
      await as(clinicA, (tx) =>
        removeEntry(tx, doc, { kind: "dental_finding", id: added.id, reason: "خطأ" }),
      ),
    ).toEqual({ ok: true });
    expect(await as(clinicA, (tx) => listChartEntries(tx, doc, patient))).toHaveLength(before - 1);
    await expect(
      as(clinicA, (tx) => tx.execute(sql`update dental_chart_entries set note = 'x' where id = ${added.id}`)),
    ).rejects.toThrow();
  });
});
