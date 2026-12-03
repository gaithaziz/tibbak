import { migrate } from "drizzle-orm/postgres-js/migrator";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, runAsTenant, type Db } from "@/server/db";
import { branches, clinics } from "@/server/db/schema";
import { uuidv7 } from "@/server/db/uuid";
import { ForbiddenError } from "@/server/permissions/errors";
import { currentBranch } from "@/server/branch";
import { archiveBranch, createBranch, listBranches, updateBranch } from "./service";

const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DATABASE_URL_MIGRATOR;

describe.skipIf(!appUrl || !ownerUrl)("branches (real Postgres)", () => {
  let owner: Db;
  let app: Db;
  const clinicId = uuidv7();
  const firstBranch = uuidv7();
  const asOwner = {
    clinicId,
    userId: "u-owner",
    memberId: uuidv7(),
    role: "owner" as const,
    discountLimitPct: null,
  };
  const asReception = { ...asOwner, role: "receptionist" as const };
  const inClinic = <T>(fn: Parameters<typeof runAsTenant<T>>[2], branchId?: string | null) =>
    runAsTenant(app, clinicId, fn, { branchId });
  const blank = { address: null, mapUrl: null, phone: null };

  beforeAll(async () => {
    owner = createDb(ownerUrl!, { max: 1 });
    app = createDb(appUrl!, { max: 1 });
    await migrate(owner, { migrationsFolder: "./drizzle" });
    await owner.insert(clinics).values({ id: clinicId, slug: `br-${clinicId.slice(-8)}`, nameAr: "عيادة" });
    await owner.insert(branches).values({
      id: firstBranch,
      clinicId,
      name: "الرئيسي",
      workingHours: { sat: [["09:00", "17:00"]] },
    });
  });

  afterAll(async () => {
    await owner.execute(sql`delete from audit_log where clinic_id = ${clinicId}`);
    await owner.execute(sql`delete from branches where clinic_id = ${clinicId}`);
    await owner.delete(clinics).where(eq(clinics.id, clinicId));
    await Promise.all([owner.$client.end(), app.$client.end()]);
  });

  it("only the owner manages branches", async () => {
    await expect(
      inClinic((tx) => createBranch(tx, asReception, { name: "x", ...blank })),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("Basic keeps one branch; Pro adds up to its limit plus bought ones", async () => {
    expect(await inClinic((tx) => createBranch(tx, asOwner, { name: "الثاني", ...blank }))).toEqual({
      ok: false,
      error: "plan_required",
    });
    await owner.update(clinics).set({ plan: "pro" }).where(eq(clinics.id, clinicId));
    const second = await inClinic((tx) => createBranch(tx, asOwner, { name: "الثاني", ...blank }));
    expect(second.ok).toBe(true);
    const third = await inClinic((tx) => createBranch(tx, asOwner, { name: "الثالث", ...blank }));
    expect(third.ok).toBe(true);
    expect(await inClinic((tx) => createBranch(tx, asOwner, { name: "الرابع", ...blank }))).toEqual({
      ok: false,
      error: "limit_reached",
    });
    await owner.update(clinics).set({ extraBranches: 1 }).where(eq(clinics.id, clinicId));
    expect((await inClinic((tx) => createBranch(tx, asOwner, { name: "الرابع", ...blank }))).ok).toBe(true);
    const { rows, limit } = await inClinic((tx) => listBranches(tx, asOwner));
    expect(rows).toHaveLength(4);
    expect(limit).toBe(4);
    // A new branch starts with the hours of the branch in use.
    expect(rows[1].workingHours).toEqual({ sat: [["09:00", "17:00"]] });
  });

  it("the branch in use is the chosen one when it is live, otherwise the first", async () => {
    const { rows } = await inClinic((tx) => listBranches(tx, asOwner));
    const second = rows[1].id;
    expect((await inClinic((tx) => currentBranch(tx), second))?.id).toBe(second);
    expect((await inClinic((tx) => currentBranch(tx), null))?.id).toBe(firstBranch);
    expect((await inClinic((tx) => currentBranch(tx), uuidv7()))?.id).toBe(firstBranch);
    expect(
      await inClinic((tx) => updateBranch(tx, asOwner, second, { name: "الثاني المعدّل", ...blank })),
    ).toEqual({
      ok: true,
    });
    expect(await inClinic((tx) => archiveBranch(tx, asOwner, second))).toEqual({ ok: true });
    // An archived branch is never "in use", even if a browser still has it chosen.
    expect((await inClinic((tx) => currentBranch(tx), second))?.id).toBe(firstBranch);
  });

  it("the last branch always stays", async () => {
    const { rows } = await inClinic((tx) => listBranches(tx, asOwner));
    for (const b of rows.slice(1)) await inClinic((tx) => archiveBranch(tx, asOwner, b.id));
    expect(await inClinic((tx) => archiveBranch(tx, asOwner, firstBranch))).toEqual({
      ok: false,
      error: "last_branch",
    });
  });
});
