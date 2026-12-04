import { purgeClinics } from "@/server/db/test-cleanup";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, runAsTenant, type Db } from "@/server/db";
import { clinics, services } from "@/server/db/schema";
import { uuidv7 } from "@/server/db/uuid";
import { ForbiddenError } from "@/server/permissions/errors";
import { applyPack } from "./apply";
import { DENTAL } from "./configs";
import { getMeasurement } from "@/features/measurements/catalog";
import { getPack, PACK_KEYS } from "./index";

describe("pack configs", () => {
  it("covers Tier 1, General and the twelve Tier 2 packs, each internally consistent", () => {
    expect(PACK_KEYS.length).toBe(15);
    for (const k of PACK_KEYS) {
      const p = getPack(k);
      expect(p.key).toBe(k);
      for (const m of p.measurements) expect(getMeasurement(m), `${k}:${m}`).not.toBeNull();
      if (p.summary === "package_progress") expect(p.widgets).toContain("packages");
      if (p.summary === "tooth_chart") expect(p.widgets).toContain("tooth_chart");
      if (p.summary === "measurement") expect(p.measurements.length).toBeGreaterThan(0);
      if (p.widgets.includes("measurements")) expect(p.measurements.length).toBeGreaterThan(0);
      expect(p.status).toBe("draft");
    }
  });
  it("shows the Progress tab (measurements widget) to physiotherapy only", () => {
    expect(PACK_KEYS.filter((k) => getPack(k).widgets.includes("measurements"))).toEqual(["physio"]);
  });
  it("falls back to the General pack for an unknown key", () => {
    expect(getPack("nonsense").key).toBe("general");
    expect(getPack(null).key).toBe("general");
  });
  it("every pack has services with sane durations and prices", () => {
    for (const k of PACK_KEYS) {
      const names = new Set<string>();
      for (const s of getPack(k).services) {
        expect(s.durationMin).toBeGreaterThanOrEqual(5);
        expect(Number.isInteger(s.priceJd * 1000)).toBe(true);
        expect(names.has(s.nameAr)).toBe(false);
        names.add(s.nameAr);
      }
    }
  });
});

const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DATABASE_URL_MIGRATOR;

describe.skipIf(!appUrl || !ownerUrl)("applying a pack (real Postgres)", () => {
  let owner: Db;
  let app: Db;
  const clinicId = uuidv7();
  const actor = { clinicId, userId: uuidv7(), memberId: uuidv7(), role: "owner" as const };
  const inClinic = <T>(fn: Parameters<typeof runAsTenant<T>>[2]) => runAsTenant(app, clinicId, fn);

  beforeAll(async () => {
    owner = createDb(ownerUrl!, { max: 1 });
    app = createDb(appUrl!, { max: 1 });
    await migrate(owner, { migrationsFolder: "./drizzle" });
    await owner.insert(clinics).values({ id: clinicId, slug: `pk-${clinicId.slice(-8)}`, nameAr: "عيادة" });
  });
  afterAll(async () => {
    if (!owner) return;
    await purgeClinics(owner, [clinicId]);
    await Promise.all([owner.$client.end(), app.$client.end()]);
  });

  it("is owner only and rejects unknown packs", async () => {
    await expect(
      inClinic((tx) => applyPack(tx, { ...actor, role: "receptionist" }, "dental")),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(await inClinic((tx) => applyPack(tx, actor, "astrology"))).toEqual({
      ok: false,
      error: "unknown_pack",
    });
  });

  it("adds the pack's services once, never duplicates, and keeps edited or switched-off ones", async () => {
    const first = await inClinic((tx) => applyPack(tx, actor, "dental"));
    expect(first).toEqual({ ok: true, added: DENTAL.services.length });
    // The owner edits a price and switches one service off.
    await owner.update(services).set({ priceFils: 99_000 }).where(eq(services.nameAr, "حشوة"));
    await owner.update(services).set({ active: false }).where(eq(services.nameAr, "خلع"));
    const again = await inClinic((tx) => applyPack(tx, actor, "dental"));
    expect(again).toEqual({ ok: true, added: 0 });
    const rows = await owner.select().from(services).where(eq(services.clinicId, clinicId));
    expect(rows).toHaveLength(DENTAL.services.length);
    expect(rows.find((r) => r.nameAr === "حشوة")?.priceFils).toBe(99_000);
    expect(rows.find((r) => r.nameAr === "خلع")?.active).toBe(false);
  });

  it("switching to another pack adds its services and keeps the old ones", async () => {
    const res = await inClinic((tx) => applyPack(tx, actor, "physio"));
    expect(res.ok && res.added).toBeGreaterThan(0);
    const [c] = await owner.select().from(clinics).where(eq(clinics.id, clinicId));
    expect(c.specialtyPack).toBe("physio");
    const rows = await owner.select().from(services).where(eq(services.clinicId, clinicId));
    expect(rows.length).toBeGreaterThan(DENTAL.services.length);
  });
});
