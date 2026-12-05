import { migrate } from "drizzle-orm/postgres-js/migrator";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, runAsTenant, type Db } from "@/server/db";
import { auditLog, bodyFindings, clinics, files, members, patients, users } from "@/server/db/schema";
import { uuidv7 } from "@/server/db/uuid";
import { ForbiddenError } from "@/server/permissions/errors";
import type { RoleKey } from "@/server/permissions/matrix";
import { listPhotos } from "./photos";
import { REGIONS, REGION_KEYS, isPhotoArea, isRegion, photoAreasFor, type PhotoArea } from "./regions";
import { addFinding, listFindings, type Actor } from "./service";
import { activeFindings, type FindingEntry } from "./state";

describe("regions and state", () => {
  it("every region key is unique and fits the 100×184 box", () => {
    expect(new Set(REGION_KEYS).size).toBe(REGION_KEYS.length);
    for (const r of REGIONS) {
      const s = r.shape;
      if (s.kind === "rect") {
        expect(s.x).toBeGreaterThanOrEqual(0);
        expect(s.x + s.w).toBeLessThanOrEqual(100);
        expect(s.y + s.h).toBeLessThanOrEqual(184);
      } else expect(s.cx + s.rx).toBeLessThanOrEqual(100);
    }
    expect(isRegion("knee_r")).toBe(true);
    expect(isRegion("elbow")).toBe(false);
  });
  it("every specialty has a short photo list, and every key it can file under is valid", () => {
    const keysOf = (a: PhotoArea) => ("key" in a ? [a.key] : [`${a.pair}_r`, `${a.pair}_l`]);
    for (const pack of [
      "dental",
      "dermatology",
      "aesthetics",
      "physio",
      "orthopedics",
      "general",
      "cardiology",
    ]) {
      const areas = photoAreasFor(pack);
      expect(areas.length).toBeLessThanOrEqual(14);
      for (const k of areas.flatMap(keysOf)) expect(isPhotoArea(k), `${pack}: ${k}`).toBe(true);
    }
    expect(photoAreasFor("dental").map((a) => ("key" in a ? a.key : a.pair))).toContain("dental_upper");
    expect(photoAreasFor("dental").some((a) => "key" in a && a.key.startsWith("knee"))).toBe(false);
    expect(photoAreasFor("cardiology")).toEqual(photoAreasFor("general"));
    expect(photoAreasFor("ophthalmology")).toEqual([{ pair: "eye" }, { key: "eyes_both" }, { key: "face" }]);
    expect(isPhotoArea("dental_x")).toBe(false);
    expect(isRegion("dental_upper")).toBe(false); // photo-only, not a body-chart region
  });
  it("in the front view the patient's right is on the viewer's left; in the back view on the right", () => {
    const x = (k: string) => {
      const s = REGIONS.find((r) => r.key === k)!.shape;
      return s.kind === "rect" ? s.x : s.cx;
    };
    expect(x("knee_r")).toBeLessThan(x("knee_l"));
    expect(x("calf_r")).toBeGreaterThan(x("calf_l"));
  });
  it("the latest entry per region and kind wins and resolved ones drop out", () => {
    let n = 0;
    const e = (region: string, kind: FindingEntry["kind"], status: FindingEntry["status"]): FindingEntry => ({
      id: String(n),
      region,
      kind,
      status,
      note: null,
      createdAt: new Date(2030, 0, 1, 0, 0, n++),
    });
    const m = activeFindings([
      e("knee_r", "pain", "active"),
      e("knee_r", "swelling", "active"),
      e("knee_r", "pain", "resolved"),
      e("head", "pain", "active"),
    ]);
    expect(m.get("knee_r")?.map((x) => x.kind)).toEqual(["swelling"]);
    expect(m.get("head")).toHaveLength(1);
  });
});

const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DATABASE_URL_MIGRATOR;

describe.skipIf(!appUrl || !ownerUrl)("body chart and photos (real Postgres)", () => {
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

  beforeAll(async () => {
    owner = createDb(ownerUrl!, { max: 1 });
    app = createDb(appUrl!, { max: 2 });
    await migrate(owner, { migrationsFolder: "./drizzle" });
    await owner.insert(clinics).values([
      { id: clinicA, slug: `bd-${clinicA.slice(-8)}`, nameAr: "أ" },
      { id: clinicB, slug: `be-${clinicB.slice(-8)}`, nameAr: "ب" },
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
      phone: "+962798000001",
      phoneKey: "798000001",
    });
    const mk = (n: number, region: string | null, uploaded: boolean) => ({
      clinicId: clinicA,
      patientId: patient,
      kind: "photo" as const,
      storageKey: `k/${uuidv7()}`,
      mime: "image/jpeg",
      sizeBytes: 10,
      region,
      uploadedAt: uploaded ? new Date(2030, 0, n) : null,
    });
    await owner
      .insert(files)
      .values([mk(1, "knee_r", true), mk(5, "knee_r", true), mk(3, null, true), mk(4, "knee_r", false)]);
  });

  afterAll(async () => {
    if (!owner) return;
    const c = sql`clinic_id in (${clinicA}, ${clinicB})`;
    await owner.delete(auditLog).where(c);
    await owner.execute(sql`delete from body_findings where ${c}`);
    await owner.execute(sql`delete from files where ${c}`);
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

  it("doctors write, assistants read, reception has no access; input is validated", async () => {
    const base = {
      patientId: patient,
      region: "knee_r",
      kind: "pain" as const,
      status: "active" as const,
      note: "عند المشي",
    };
    await expect(as(clinicA, (tx) => addFinding(tx, asst, base))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(as(clinicA, (tx) => listFindings(tx, rec, patient))).rejects.toBeInstanceOf(ForbiddenError);
    expect(await as(clinicA, (tx) => addFinding(tx, doc, { ...base, region: "elbow" }))).toEqual({
      ok: false,
      error: "invalid",
    });
    expect(await as(clinicA, (tx) => addFinding(tx, doc, { ...base, note: "x".repeat(201) }))).toEqual({
      ok: false,
      error: "invalid",
    });
    expect((await as(clinicA, (tx) => addFinding(tx, doc, base))).ok).toBe(true);
    expect(await as(clinicA, (tx) => listFindings(tx, asst, patient))).toHaveLength(1);
  });

  it("the log is append-only and per clinic", async () => {
    await expect(as(clinicA, (tx) => tx.update(bodyFindings).set({ note: "x" }))).rejects.toThrow();
    await expect(as(clinicA, (tx) => tx.delete(bodyFindings))).rejects.toThrow();
    expect(await as(clinicB, (tx) => tx.select().from(bodyFindings))).toEqual([]);
  });

  it("lists only confirmed photos, oldest first, with their region; reception can't list", async () => {
    const rows = await as(clinicA, (tx) => listPhotos(tx, { ...doc, role: "owner" }, patient));
    expect(rows.map((r) => r.region)).toEqual(["knee_r", null, "knee_r"]);
    await expect(as(clinicA, (tx) => listPhotos(tx, rec, patient))).rejects.toBeInstanceOf(ForbiddenError);
  });
});
