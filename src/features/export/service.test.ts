import { execFileSync, spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, runAsTenant, type Db } from "@/server/db";
import { auditLog, clinics, dataExports, files, members, patients, users } from "@/server/db/schema";
import { uuidv7 } from "@/server/db/uuid";
import { ForbiddenError } from "@/server/permissions/errors";
import type { RoleKey } from "@/server/permissions/matrix";
import { buildExport, EXCLUDED, EXPORT_TABLES, type ExportIo } from "./job";
import { authorizeExportPart, listExports, requestExport, type Actor } from "./service";

const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DATABASE_URL_MIGRATOR;
const hasUnzip = spawnSync("unzip", ["-v"]).status === 0;

describe.skipIf(!appUrl || !ownerUrl)("data export (real Postgres)", () => {
  let owner: Db;
  let app: Db;
  const clinicA = uuidv7();
  const clinicB = uuidv7();
  const ids = { own: uuidv7(), rec: uuidv7() };
  const userIds = { own: uuidv7(), rec: uuidv7() };
  const roles: Record<keyof typeof ids, RoleKey> = { own: "owner", rec: "receptionist" };
  const actor = (k: keyof typeof ids, clinicId = clinicA): Actor => ({
    clinicId,
    userId: userIds[k],
    memberId: ids[k],
    role: roles[k],
  });
  const as = <T>(clinicId: string, fn: Parameters<typeof runAsTenant<T>>[2]) =>
    runAsTenant(app, clinicId, fn);

  beforeAll(async () => {
    owner = createDb(ownerUrl!, { max: 1 });
    app = createDb(appUrl!, { max: 2 });
    await migrate(owner, { migrationsFolder: "./drizzle" });
    await owner.insert(clinics).values([
      { id: clinicA, slug: `ea-${clinicA.slice(-8)}`, nameAr: "أ" },
      { id: clinicB, slug: `eb-${clinicB.slice(-8)}`, nameAr: "ب" },
    ]);
    await owner
      .insert(users)
      .values(Object.entries(userIds).map(([k, id]) => ({ id, name: `م ${k}`, email: `${id}@t.test` })));
    await owner.insert(members).values(
      (Object.keys(ids) as (keyof typeof ids)[]).map((k) => ({
        id: ids[k],
        clinicId: clinicA,
        userId: userIds[k],
        role: roles[k],
        isPractitioner: false,
        status: "active" as const,
      })),
    );
    await owner.insert(patients).values([
      { clinicId: clinicA, fileNo: 1, nameAr: "مريض أ", phone: "+962793000001", phoneKey: "793000001" },
      { clinicId: clinicB, fileNo: 1, nameAr: "مريض ب السري", phone: "+962793000002", phoneKey: "793000002" },
    ]);
  });

  afterAll(async () => {
    await owner.execute(
      sql`delete from audit_log where clinic_id in (${clinicA}, ${clinicB}) and action like 'data.%'`,
    );
  });

  it("covers every tenant table: exported, or excluded on purpose (so a new table can't be forgotten)", async () => {
    const rows = (await owner.execute(
      sql`select distinct table_name from information_schema.columns where table_schema='public' and column_name='clinic_id'`,
    )) as unknown as { table_name: string }[];
    const covered = new Set<string>([...EXPORT_TABLES, ...Object.keys(EXCLUDED)]);
    expect(rows.map((r) => r.table_name).filter((t) => !covered.has(t))).toEqual([]);
  });

  it("is for the owner only, one at a time, three a day", async () => {
    await expect(as(clinicA, (tx) => requestExport(tx, actor("rec")))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(as(clinicA, (tx) => listExports(tx, actor("rec")))).rejects.toBeInstanceOf(ForbiddenError);
    const first = await as(clinicA, (tx) => requestExport(tx, actor("own")));
    expect(first.ok).toBe(true);
    expect(await as(clinicA, (tx) => requestExport(tx, actor("own")))).toEqual({
      ok: false,
      error: "in_progress",
    });
    if (!first.ok) return;
    await owner.update(dataExports).set({ status: "failed" }).where(eq(dataExports.id, first.id));
    expect((await as(clinicA, (tx) => requestExport(tx, actor("own")))).ok).toBe(true);
    await owner.update(dataExports).set({ status: "failed" }).where(eq(dataExports.clinicId, clinicA));
    expect((await as(clinicA, (tx) => requestExport(tx, actor("own")))).ok).toBe(true);
    await owner.update(dataExports).set({ status: "failed" }).where(eq(dataExports.clinicId, clinicA));
    expect(await as(clinicA, (tx) => requestExport(tx, actor("own")))).toEqual({
      ok: false,
      error: "too_many",
    });
    // Another clinic is unaffected and sees none of it.
    expect(await as(clinicB, (tx) => listExports(tx, actor("own", clinicB)))).toEqual([]);
    expect((await as(clinicB, (tx) => requestExport(tx, actor("own", clinicB)))).ok).toBe(true);
  });

  it.skipIf(!hasUnzip)(
    "builds CSV tables and streams files into ZIP parts, hiding secrets and other clinics' rows",
    async () => {
      await owner
        .delete(dataExports)
        .where(eq(dataExports.clinicId, clinicA))
        .catch(() => {});
      const [{ id: exportId }] = await owner
        .insert(dataExports)
        .values({ clinicId: clinicA, requestedBy: ids.own })
        .returning({ id: dataExports.id });
      const [pt] = await owner
        .select({ id: patients.id })
        .from(patients)
        .where(eq(patients.clinicId, clinicA));
      const fileA = uuidv7();
      const fileB = uuidv7();
      const gone = uuidv7();
      const base = {
        clinicId: clinicA,
        patientId: pt.id,
        kind: "xray" as const,
        mime: "image/png",
        uploadedBy: ids.own,
        uploadedAt: new Date(),
      };
      await owner.insert(files).values([
        { ...base, id: fileA, storageKey: `k/${fileA}.png`, sizeBytes: 600 },
        { ...base, id: fileB, storageKey: `k/${fileB}.png`, sizeBytes: 600 },
        { ...base, id: gone, storageKey: `k/${gone}.png`, sizeBytes: 10 },
        { ...base, id: uuidv7(), storageKey: `k/${uuidv7()}-pending.png`, sizeBytes: 10, uploadedAt: null },
      ]);
      const dir = await mkdtemp(join(tmpdir(), "export-test-"));
      const uploaded: Record<string, string> = {};
      const io: ExportIo = {
        partLimit: 1000, // small, to force a second part
        stream: async (key) => (key.includes(gone) ? null : Readable.from([Buffer.alloc(600, 1)])),
        upload: async (key, path) => {
          const copy = join(dir, key.split("/").pop()!);
          await writeFile(copy, await readFile(path));
          uploaded[key] = copy;
        },
      };
      try {
        await buildExport(app, clinicA, exportId, io, new Date("2031-04-01T10:00:00Z"));
        const [row] = await owner.select().from(dataExports).where(eq(dataExports.id, exportId));
        expect(row).toMatchObject({ status: "ready", error: null });
        expect(row.parts.length).toBeGreaterThanOrEqual(2);
        expect(row.expiresAt!.getTime()).toBe(new Date("2031-04-08T10:00:00Z").getTime());
        expect(row.parts[0].key).toContain(`clinics/${clinicA}/exports/${exportId}-1.zip`);
        const all = row.parts
          .map((p) => execFileSync("unzip", ["-l", uploaded[p.key]], { encoding: "utf8" }))
          .join("\n");
        for (const part of row.parts)
          expect(execFileSync("unzip", ["-t", uploaded[part.key]], { encoding: "utf8" })).toContain(
            "No errors detected",
          );
        expect(all).toContain("tables/patients.csv");
        expect(all).toContain("tables/members.csv");
        expect(all).toContain("README.txt");
        expect(all).toContain(`files/1/${fileA}.png`);
        expect(all).toContain(`files/1/${fileB}.png`);
        expect(all).toContain("files_missing.txt");
        expect(all).not.toContain("pending");
        const patientsCsv = execFileSync("unzip", ["-p", uploaded[row.parts[0].key], "tables/patients.csv"], {
          encoding: "utf8",
        });
        expect(patientsCsv).toContain("مريض أ");
        expect(patientsCsv).not.toContain("مريض ب السري"); // another clinic's patient
        const filesCsv = execFileSync("unzip", ["-p", uploaded[row.parts[0].key], "tables/files.csv"], {
          encoding: "utf8",
        });
        expect(filesCsv).not.toContain("storage_key");
        expect(filesCsv).not.toContain(`k/${fileA}`);
        const staff = execFileSync("unzip", ["-p", uploaded[row.parts[0].key], "tables/members.csv"], {
          encoding: "utf8",
        });
        expect(staff).toContain("owner");
        expect(staff).not.toMatch(/password|hash|token/i);
        const log = await owner.select().from(auditLog).where(eq(auditLog.entityId, exportId));
        expect(log.map((l) => l.action)).toContain("data.export_ready");
        // Downloading: owner only, audited, and expired exports are refused.
        expect(
          await as(clinicA, (tx) =>
            authorizeExportPart(tx, actor("own"), exportId, 1, new Date("2031-04-02T00:00:00Z")),
          ),
        ).toMatchObject({ ok: true, key: row.parts[0].key });
        await expect(
          as(clinicA, (tx) => authorizeExportPart(tx, actor("rec"), exportId, 1)),
        ).rejects.toBeInstanceOf(ForbiddenError);
        expect(await as(clinicA, (tx) => authorizeExportPart(tx, actor("own"), exportId, 99))).toEqual({
          ok: false,
          error: "not_found",
        });
        expect(
          await as(clinicA, (tx) =>
            authorizeExportPart(tx, actor("own"), exportId, 1, new Date("2031-04-09T00:00:00Z")),
          ),
        ).toEqual({ ok: false, error: "expired" });
        expect(
          await as(clinicB, (tx) => authorizeExportPart(tx, actor("own", clinicB), exportId, 1)),
        ).toEqual({ ok: false, error: "not_found" });
        const dl = await owner.select().from(auditLog).where(eq(auditLog.entityId, exportId));
        expect(dl.some((l) => l.action === "data.export_download")).toBe(true);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  );

  it("marks a failed build as failed with a code only", async () => {
    const [{ id }] = await owner
      .insert(dataExports)
      .values({ clinicId: clinicB, requestedBy: ids.own })
      .returning({ id: dataExports.id })
      .catch(async () => {
        // members of clinic B: use a fresh one
        const m = uuidv7();
        const u = uuidv7();
        await owner.insert(users).values({ id: u, name: "x", email: `${u}@t.test` });
        await owner
          .insert(members)
          .values({ id: m, clinicId: clinicB, userId: u, role: "owner", status: "active" });
        return owner
          .insert(dataExports)
          .values({ clinicId: clinicB, requestedBy: m })
          .returning({ id: dataExports.id });
      });
    await buildExport(app, clinicB, id, {
      stream: async () => null,
      upload: async () => {
        throw new Error("storage down");
      },
    });
    const [row] = await owner.select().from(dataExports).where(eq(dataExports.id, id));
    expect(row).toMatchObject({ status: "failed", error: "build_failed" });
  });
});
