import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, runAsTenant, type Db } from "@/server/db";
import { clinics } from "@/server/db/schema";
import { uuidv7 } from "@/server/db/uuid";
import { ForbiddenError } from "@/server/permissions/errors";
import { deleteObject, getObjectBytes, isStorageConfigured } from "@/server/storage";
import { LOGO_MAX_BYTES, removeLogo, saveLogo, sniffImage } from "./logo";
import type { Actor } from "./service";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 1, 2, 3]);

describe("sniffImage", () => {
  it("trusts the bytes, not the claimed type", () => {
    expect(sniffImage(PNG)).toBe("image/png");
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toBe("image/jpeg");
    expect(sniffImage(new TextEncoder().encode("<svg onload=alert(1)></svg>"))).toBeNull();
    expect(sniffImage(new TextEncoder().encode("GIF89a......."))).toBeNull();
  });
});

const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DATABASE_URL_MIGRATOR;

describe.skipIf(!appUrl || !ownerUrl || !isStorageConfigured())("clinic logo (real Postgres + S3)", () => {
  let owner: Db;
  let app: Db;
  const clinicId = uuidv7();
  const asOwner: Actor = { clinicId, userId: uuidv7(), memberId: uuidv7(), role: "owner" };
  const asReceptionist: Actor = { ...asOwner, role: "receptionist" };
  const inClinic = <T>(fn: Parameters<typeof runAsTenant<T>>[2]) => runAsTenant(app, clinicId, fn);

  beforeAll(async () => {
    owner = createDb(ownerUrl!, { max: 1 });
    app = createDb(appUrl!, { max: 1 });
    await migrate(owner, { migrationsFolder: "./drizzle" });
    await owner.insert(clinics).values({ id: clinicId, slug: `logo-${clinicId.slice(-8)}`, nameAr: "عيادة" });
  });
  afterAll(async () => {
    if (!owner) return;
    await owner.execute(sql`delete from audit_log where clinic_id = ${clinicId}`);
    await owner.delete(clinics).where(eq(clinics.id, clinicId));
    await Promise.all([owner.$client.end(), app.$client.end()]);
  });

  it("is owner only, refuses non-images and oversized files", async () => {
    await expect(inClinic((tx) => saveLogo(tx, asReceptionist, PNG))).rejects.toBeInstanceOf(ForbiddenError);
    expect(await inClinic((tx) => saveLogo(tx, asOwner, new TextEncoder().encode("<svg/>")))).toEqual({
      ok: false,
      error: "bad_type",
    });
    const big = new Uint8Array(LOGO_MAX_BYTES + 1);
    big.set(PNG);
    expect(await inClinic((tx) => saveLogo(tx, asOwner, big))).toEqual({ ok: false, error: "too_large" });
  });

  it("stores the logo, replaces it (deleting the old object) and removes it", async () => {
    const first = await inClinic((tx) => saveLogo(tx, asOwner, PNG));
    expect(first.ok && first.logoKey).toMatch(/^clinics\/.+\/logo\/.+\.png$/);
    if (!first.ok || !first.logoKey) return;
    expect(await getObjectBytes(first.logoKey)).not.toBeNull();
    const second = await inClinic((tx) => saveLogo(tx, asOwner, PNG));
    if (!second.ok || !second.logoKey) throw new Error("second upload failed");
    expect(second.logoKey).not.toBe(first.logoKey);
    // The replaced object is handed back for deletion after commit, not deleted inside the transaction.
    expect(second.staleKey).toBe(first.logoKey);
    expect(await getObjectBytes(first.logoKey)).not.toBeNull();
    await deleteObject(first.logoKey);
    const removed = await inClinic((tx) => removeLogo(tx, asOwner));
    expect(removed.ok && removed.staleKey).toBe(second.logoKey);
    await deleteObject(second.logoKey);
    const [row] = await owner.select({ key: clinics.logoKey }).from(clinics).where(eq(clinics.id, clinicId));
    expect(row.key).toBeNull();
  });
});
