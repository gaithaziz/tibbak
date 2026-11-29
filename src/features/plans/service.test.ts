import { migrate } from "drizzle-orm/postgres-js/migrator";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, runAsTenant, type Db } from "@/server/db";
import { auditLog, clinics, members, patients, planItems, treatmentPlans, users } from "@/server/db/schema";
import { uuidv7 } from "@/server/db/uuid";
import { ForbiddenError } from "@/server/permissions/errors";
import type { RoleKey } from "@/server/permissions/matrix";
import { addItem, createPlan, listPlans, setItemStatus, type Actor } from "./service";

const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DATABASE_URL_MIGRATOR;

describe.skipIf(!appUrl || !ownerUrl)("treatment plans (real Postgres)", () => {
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
  let planId = "";
  let itemId = "";

  beforeAll(async () => {
    owner = createDb(ownerUrl!, { max: 1 });
    app = createDb(appUrl!, { max: 2 });
    await migrate(owner, { migrationsFolder: "./drizzle" });
    await owner.insert(clinics).values([
      { id: clinicA, slug: `tp-${clinicA.slice(-8)}`, nameAr: "أ" },
      { id: clinicB, slug: `tq-${clinicB.slice(-8)}`, nameAr: "ب" },
    ]);
    await owner
      .insert(users)
      .values(Object.entries(userIds).map(([k, id]) => ({ id, name: `م ${k}`, email: `${id}@test.test` })));
    const roles: Record<keyof typeof ids, RoleKey> = {
      doc: "doctor",
      asst: "assistant",
      rec: "receptionist",
    };
    await owner
      .insert(members)
      .values(
        (Object.keys(ids) as (keyof typeof ids)[]).map((k) => ({
          id: ids[k],
          clinicId: clinicA,
          userId: userIds[k],
          role: roles[k],
          isPractitioner: k === "doc",
          status: "active" as const,
        })),
      );
    await owner
      .insert(patients)
      .values({
        id: patient,
        clinicId: clinicA,
        fileNo: 1,
        nameAr: "مريض",
        phone: "+962794000001",
        phoneKey: "794000001",
      });
  });

  afterAll(async () => {
    if (!owner) return;
    const c = sql`clinic_id in (${clinicA}, ${clinicB})`;
    await owner.delete(auditLog).where(c);
    await owner.execute(sql`delete from plan_items where ${c}`);
    await owner.execute(sql`delete from treatment_plans where ${c}`);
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

  it("doctors write, assistants only read, reception sees nothing", async () => {
    await expect(as(clinicA, (tx) => createPlan(tx, asst, patient, "خطة"))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(as(clinicA, (tx) => listPlans(tx, rec, patient))).rejects.toBeInstanceOf(ForbiddenError);
    const res = await as(clinicA, (tx) => createPlan(tx, doc, patient, "خطة علاج"));
    expect(res.ok).toBe(true);
    if (res.ok) planId = res.id;
    expect(await as(clinicA, (tx) => listPlans(tx, asst, patient))).toHaveLength(1);
  });

  it("validates items (FDI tooth, price, phase) and totals ignore cancelled ones", async () => {
    expect(
      await as(clinicA, (tx) =>
        addItem(tx, doc, planId, { phase: 1, description: "حشوة", tooth: 99, priceFils: 1000 }),
      ),
    ).toEqual({ ok: false, error: "invalid" });
    expect(
      await as(clinicA, (tx) =>
        addItem(tx, doc, planId, { phase: 0, description: "حشوة", tooth: 16, priceFils: 1000 }),
      ),
    ).toEqual({ ok: false, error: "invalid" });
    const a = await as(clinicA, (tx) =>
      addItem(tx, doc, planId, { phase: 1, description: "حشوة", tooth: 16, priceFils: 35_000 }),
    );
    const b = await as(clinicA, (tx) =>
      addItem(tx, doc, planId, { phase: 2, description: "تاج", tooth: 46, priceFils: 150_000 }),
    );
    const c = await as(clinicA, (tx) =>
      addItem(tx, doc, planId, { phase: 2, description: "تنظيف", tooth: null, priceFils: 25_000 }),
    );
    if (!a.ok || !b.ok || !c.ok) throw new Error("add failed");
    itemId = a.id;
    await as(clinicA, (tx) => setItemStatus(tx, doc, b.id, "cancelled"));
    expect((await as(clinicA, (tx) => setItemStatus(tx, doc, a.id, "done"))).ok).toBe(true);
    const [plan] = await as(clinicA, (tx) => listPlans(tx, doc, patient));
    expect(plan).toMatchObject({ totalFils: 60_000, doneFils: 35_000, remainingFils: 25_000 });
  });

  it("done is final; cancelled can be restored; booking needs this patient's appointment", async () => {
    expect(await as(clinicA, (tx) => setItemStatus(tx, doc, itemId, "planned"))).toEqual({
      ok: false,
      error: "invalid_state",
    });
    expect(await as(clinicA, (tx) => setItemStatus(tx, doc, itemId, "booked"))).toEqual({
      ok: false,
      error: "invalid_state",
    });
    const [cancelled] = (await as(clinicA, (tx) => listPlans(tx, doc, patient)))[0].items.filter(
      (i) => i.status === "cancelled",
    );
    expect((await as(clinicA, (tx) => setItemStatus(tx, doc, cancelled.id, "planned"))).ok).toBe(true);
    const [open] = (await as(clinicA, (tx) => listPlans(tx, doc, patient)))[0].items.filter(
      (i) => i.status === "planned",
    );
    expect(await as(clinicA, (tx) => setItemStatus(tx, doc, open.id, "booked"))).toEqual({
      ok: false,
      error: "invalid",
    });
  });

  it("is isolated per clinic and nothing can be hard-deleted by the app", async () => {
    expect(await as(clinicB, (tx) => tx.select().from(treatmentPlans))).toEqual([]);
    expect(await as(clinicB, (tx) => tx.select().from(planItems))).toEqual([]);
    await expect(as(clinicA, (tx) => tx.delete(planItems))).rejects.toThrow();
    await expect(as(clinicA, (tx) => tx.delete(treatmentPlans))).rejects.toThrow();
  });
});
