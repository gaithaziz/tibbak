import { migrate } from "drizzle-orm/postgres-js/migrator";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyPack } from "@/features/packs/apply";
import { createDb, runAsTenant, type Db } from "@/server/db";
import {
  auditLog,
  clinics,
  exerciseAssignments,
  exercises,
  members,
  patients,
  users,
} from "@/server/db/schema";
import { uuidv7 } from "@/server/db/uuid";
import { ForbiddenError } from "@/server/permissions/errors";
import type { RoleKey } from "@/server/permissions/matrix";
import {
  assignExercise,
  listAssignments,
  listLibrary,
  shareProgramme,
  stopExercise,
  type Actor,
} from "./service";
import { doseLine, programmeText } from "./text";

describe("programme text", () => {
  it("writes the dose in Arabic with Arabic digits and skips what is empty", () => {
    expect(doseLine({ sets: 3, reps: 10, holdSeconds: null, timesPerDay: 2, daysPerWeek: 5 })).toBe(
      "٣ مجموعات × ١٠ تكرارًا · ٢ مرات يوميًا · ٥ أيام أسبوعيًا",
    );
    expect(doseLine({ sets: null, reps: null, holdSeconds: 30, timesPerDay: null, daysPerWeek: null })).toBe(
      "ثبات ٣٠ ث",
    );
    const text = programmeText("عيادة", [
      {
        id: "1",
        name: "الجسر",
        instructions: "ارفع الحوض",
        note: null,
        startedOn: "2030-01-01",
        stoppedOn: null,
        sets: 2,
        reps: 8,
        holdSeconds: null,
        timesPerDay: null,
        daysPerWeek: null,
      },
    ]);
    expect(text).toContain("١. الجسر");
    expect(text).toContain("ارفع الحوض");
  });
});

const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DATABASE_URL_MIGRATOR;

describe.skipIf(!appUrl || !ownerUrl)("home exercises (real Postgres)", () => {
  let owner: Db;
  let app: Db;
  const clinicA = uuidv7();
  const clinicB = uuidv7();
  const ids = { own: uuidv7(), doc: uuidv7(), asst: uuidv7(), rec: uuidv7() };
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
  const own = actor("own", "owner");
  const doc = actor("doc", "doctor");
  const asst = actor("asst", "assistant");
  const rec = actor("rec", "receptionist");
  const as = <T>(clinicId: string, fn: Parameters<typeof runAsTenant<T>>[2]) =>
    runAsTenant(app, clinicId, fn);
  const dose = { sets: 3, reps: 10, holdSeconds: null, timesPerDay: 2, daysPerWeek: 5 };
  let assignmentId = "";

  beforeAll(async () => {
    owner = createDb(ownerUrl!, { max: 1 });
    app = createDb(appUrl!, { max: 2 });
    await migrate(owner, { migrationsFolder: "./drizzle" });
    await owner.insert(clinics).values([
      { id: clinicA, slug: `ex-${clinicA.slice(-8)}`, nameAr: "أ" },
      { id: clinicB, slug: `ey-${clinicB.slice(-8)}`, nameAr: "ب" },
    ]);
    await owner
      .insert(users)
      .values(Object.entries(userIds).map(([k, id]) => ({ id, name: `م ${k}`, email: `${id}@test.test` })));
    const roles: Record<keyof typeof ids, RoleKey> = {
      own: "owner",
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
      phone: "+962796000001",
      phoneKey: "796000001",
    });
  });

  afterAll(async () => {
    if (!owner) return;
    const c = sql`clinic_id in (${clinicA}, ${clinicB})`;
    await owner.delete(auditLog).where(c);
    await owner.execute(sql`delete from exercise_assignments where ${c}`);
    await owner.execute(sql`delete from exercises where ${c}`);
    await owner.execute(sql`delete from services where ${c}`);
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

  it("applying the physio pack seeds the library once", async () => {
    const first = await as(clinicA, (tx) => applyPack(tx, own, "physio"));
    expect(first.ok).toBe(true);
    const lib = await as(clinicA, (tx) => listLibrary(tx, doc));
    expect(lib.length).toBeGreaterThan(5);
    await as(clinicA, (tx) => applyPack(tx, own, "physio"));
    expect(await as(clinicA, (tx) => listLibrary(tx, doc))).toHaveLength(lib.length);
  });

  it("doctors assign, assistants only read, reception sees nothing", async () => {
    const [ex] = await as(clinicA, (tx) => listLibrary(tx, doc));
    await expect(
      as(clinicA, (tx) => assignExercise(tx, asst, { patientId: patient, exerciseId: ex.id, ...dose })),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(as(clinicA, (tx) => listAssignments(tx, rec, patient))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    const res = await as(clinicA, (tx) =>
      assignExercise(tx, doc, { patientId: patient, exerciseId: ex.id, ...dose, note: "ببطء" }),
    );
    expect(res.ok).toBe(true);
    if (res.ok) assignmentId = res.id;
    expect(await as(clinicA, (tx) => listAssignments(tx, asst, patient))).toHaveLength(1);
  });

  it("validates the dose, and a custom exercise joins the library", async () => {
    const [ex] = await as(clinicA, (tx) => listLibrary(tx, doc));
    expect(
      await as(clinicA, (tx) =>
        assignExercise(tx, doc, { patientId: patient, exerciseId: ex.id, ...dose, sets: 99 }),
      ),
    ).toEqual({ ok: false, error: "invalid" });
    expect(await as(clinicA, (tx) => assignExercise(tx, doc, { patientId: patient, ...dose }))).toEqual({
      ok: false,
      error: "invalid",
    });
    const before = (await as(clinicA, (tx) => listLibrary(tx, doc))).length;
    const res = await as(clinicA, (tx) =>
      assignExercise(tx, doc, {
        patientId: patient,
        custom: { name: "تمرين خاص", instructions: "افعل كذا" },
        ...dose,
      }),
    );
    expect(res.ok).toBe(true);
    expect((await as(clinicA, (tx) => listLibrary(tx, doc))).length).toBe(before + 1);
  });

  it("copies name and instructions, so editing the library never rewrites what was given", async () => {
    await owner
      .update(exercises)
      .set({ nameAr: "اسم جديد", instructions: "تعليمات جديدة" })
      .where(eq(exercises.clinicId, clinicA));
    const rows = await as(clinicA, (tx) => listAssignments(tx, doc, patient));
    expect(rows.some((r) => r.name === "اسم جديد")).toBe(false);
    expect(rows.every((r) => r.instructions !== "تعليمات جديدة")).toBe(true);
  });

  it("stopping keeps the row; sharing is audited and lists only active exercises", async () => {
    expect((await as(clinicA, (tx) => stopExercise(tx, doc, assignmentId))).ok).toBe(true);
    await as(clinicA, (tx) => stopExercise(tx, doc, assignmentId));
    const share = await as(clinicA, (tx) => shareProgramme(tx, doc, patient));
    expect(share.ok && share.active.some((x) => x.id === assignmentId)).toBe(false);
    const events = await owner
      .select()
      .from(auditLog)
      .where(sql`clinic_id = ${clinicA} and action in ('exercise.stop','exercise.share')`);
    expect(events.filter((e) => e.action === "exercise.stop")).toHaveLength(1);
    expect(events.some((e) => e.action === "exercise.share")).toBe(true);
  });

  it("is isolated per clinic and not hard-deletable by the app", async () => {
    expect(await as(clinicB, (tx) => tx.select().from(exerciseAssignments))).toEqual([]);
    expect(await as(clinicB, (tx) => tx.select().from(exercises))).toEqual([]);
    await expect(as(clinicA, (tx) => tx.delete(exerciseAssignments))).rejects.toThrow();
    await expect(as(clinicA, (tx) => tx.delete(exercises))).rejects.toThrow();
  });
});
