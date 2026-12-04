import { migrate } from "drizzle-orm/postgres-js/migrator";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, runAsTenant, type Db } from "@/server/db";
import {
  appointments,
  auditLog,
  branches,
  clinicalNotes,
  clinics,
  files,
  members,
  orders,
  patients,
  services,
  users,
  visits,
} from "@/server/db/schema";
import { storageUsedBytes } from "@/features/subscription/storage-use";
import {
  folderOf,
  listFolders,
  moveFile,
  saveFolder,
  setFolderHidden,
  moveFolder,
} from "@/features/files/folders";
import { uuidv7 } from "@/server/db/uuid";
import { listRemoved, removableIds, removeEntry, restoreEntry } from "@/features/records/removal";
import { rememberGrants } from "@/server/permissions/custom-grants";
import type { RoleKey } from "@/server/permissions/matrix";
import {
  addNote,
  amendNote,
  authorizeDownload,
  confirmUpload,
  createOrder,
  ForbiddenError,
  getRecord,
  pendingOrdersForUpload,
  requestUpload,
  reviewOrder,
  signNote,
  updateNote,
  type Actor,
} from "./service";

const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DATABASE_URL_MIGRATOR;

describe.skipIf(!appUrl || !ownerUrl)("clinical record (real Postgres)", () => {
  let owner: Db;
  let app: Db;
  const clinicA = uuidv7();
  const clinicB = uuidv7();
  const ids = { docA: uuidv7(), docB: uuidv7(), rec: uuidv7(), asst: uuidv7(), own: uuidv7(), acc: uuidv7() };
  const userIds = Object.fromEntries(Object.keys(ids).map((k) => [k, uuidv7()])) as Record<
    keyof typeof ids,
    string
  >;
  const p1 = uuidv7(); // docA's patient
  const p2 = uuidv7(); // nobody's patient yet
  const as = <T>(clinicId: string, fn: Parameters<typeof runAsTenant<T>>[2]) =>
    runAsTenant(app, clinicId, fn);
  const actor = (k: keyof typeof ids, role: RoleKey, clinicId = clinicA): Actor => ({
    clinicId,
    userId: userIds[k],
    memberId: ids[k],
    role,
  });
  const docA = actor("docA", "doctor");
  const docB = actor("docB", "doctor");
  const rec = actor("rec", "receptionist");
  const asst = actor("asst", "assistant");
  const own = actor("own", "owner");
  const acc = actor("acc", "accountant");
  let noteId = "";
  let orderId = "";
  let resultFileId = "";

  beforeAll(async () => {
    owner = createDb(ownerUrl!, { max: 1 });
    app = createDb(appUrl!, { max: 2 });
    await migrate(owner, { migrationsFolder: "./drizzle" });
    await owner.insert(clinics).values([
      { id: clinicA, slug: `ka-${clinicA.slice(-8)}`, nameAr: "عيادة أ" },
      { id: clinicB, slug: `kb-${clinicB.slice(-8)}`, nameAr: "عيادة ب" },
    ]);
    const [branch] = await owner.insert(branches).values({ clinicId: clinicA, name: "الفرع" }).returning();
    await owner
      .insert(users)
      .values(Object.entries(userIds).map(([k, id]) => ({ id, name: `م ${k}`, email: `${id}@test.test` })));
    const roles: Record<keyof typeof ids, RoleKey> = {
      docA: "doctor",
      docB: "doctor",
      rec: "receptionist",
      asst: "assistant",
      own: "owner",
      acc: "accountant",
    };
    await owner.insert(members).values(
      (Object.keys(ids) as (keyof typeof ids)[]).map((k) => ({
        id: ids[k],
        clinicId: clinicA,
        userId: userIds[k],
        role: roles[k],
        isPractitioner: k.startsWith("doc") || k === "own",
        status: "active" as const,
      })),
    );
    await owner.insert(patients).values(
      [p1, p2].map((id, i) => ({
        id,
        clinicId: clinicA,
        fileNo: i + 1,
        nameAr: `مريض ${i}`,
        phone: `+96279200000${i}`,
        phoneKey: `79200000${i}`,
      })),
    );
    const serviceId = uuidv7();
    await owner
      .insert(services)
      .values({ id: serviceId, clinicId: clinicA, nameAr: "فحص", durationMin: 20, priceFils: 15_000 });
    await owner.insert(appointments).values({
      clinicId: clinicA,
      branchId: branch.id,
      patientId: p1,
      practitionerId: ids.docA,
      serviceId,
      startsAt: new Date("2030-01-06T06:00:00Z"),
      endsAt: new Date("2030-01-06T06:20:00Z"),
    });
  });

  afterAll(async () => {
    if (!owner) return;
    const c = sql`clinic_id in (${clinicA}, ${clinicB})`;
    await owner.delete(auditLog).where(c);
    await owner.execute(
      sql`update orders set result_file_id = null where clinic_id in (${clinicA}, ${clinicB})`,
    );
    await owner.execute(sql`delete from orders where clinic_id in (${clinicA}, ${clinicB})`);
    await owner.execute(sql`delete from files where clinic_id in (${clinicA}, ${clinicB})`);
    await owner.execute(sql`delete from file_folders where clinic_id in (${clinicA}, ${clinicB})`);
    await owner.execute(
      sql`delete from clinical_notes where clinic_id in (${clinicA}, ${clinicB}) and amends_note_id is not null`,
    );
    await owner.execute(sql`alter table clinical_notes disable trigger clinical_notes_locked`);
    await owner.execute(sql`delete from clinical_notes where clinic_id in (${clinicA}, ${clinicB})`);
    await owner.execute(sql`alter table clinical_notes enable trigger clinical_notes_locked`);
    await owner.execute(sql`delete from visits where clinic_id in (${clinicA}, ${clinicB})`);
    await owner.execute(sql`delete from appointments where clinic_id in (${clinicA}, ${clinicB})`);
    await owner.delete(services).where(c);
    await owner.delete(patients).where(c);
    await owner.delete(members).where(c);
    await owner.delete(branches).where(c);
    await owner.delete(users).where(sql`id in ${Object.values(userIds)}`);
    await owner.delete(clinics).where(sql`id in (${clinicA}, ${clinicB})`);
    await owner.$client.end();
    await app.$client.end();
  });

  it("the receptionist and accountant can't read the record or write notes", async () => {
    for (const a of [rec, acc]) {
      await expect(as(clinicA, (tx) => getRecord(tx, a, p1))).rejects.toBeInstanceOf(ForbiddenError);
      await expect(as(clinicA, (tx) => addNote(tx, a, p1, "x"))).rejects.toBeInstanceOf(ForbiddenError);
    }
  });

  it("a doctor reads and writes every patient of the clinic, booked with them or not", async () => {
    const note = await as(clinicA, (tx) => addNote(tx, docA, p1, "  شكوى من ألم  "));
    expect(note.ok).toBe(true);
    if (note.ok) noteId = note.id;
    const record = await as(clinicA, (tx) => getRecord(tx, docA, p1));
    expect(record?.notes.map((n) => n.body)).toEqual(["شكوى من ألم"]);
    expect(await as(clinicA, (tx) => getRecord(tx, docA, p2))).not.toBeNull(); // no appointment with p2
    expect(await as(clinicA, (tx) => getRecord(tx, docB, p1))).not.toBeNull(); // another doctor's patient
  });

  it("a custom role limited to own patients reads and writes only those", async () => {
    rememberGrants(ids.docB, { "clinical.view_edit": { level: "own" } });
    try {
      await expect(as(clinicA, (tx) => getRecord(tx, docB, p1))).rejects.toBeInstanceOf(ForbiddenError);
      await expect(as(clinicA, (tx) => addNote(tx, docB, p2, "x"))).rejects.toBeInstanceOf(ForbiddenError);
    } finally {
      rememberGrants(ids.docB, null);
    }
  });

  it("the assistant reads everything but cannot write; the owner can do both", async () => {
    expect((await as(clinicA, (tx) => getRecord(tx, asst, p2)))?.notes).toEqual([]);
    await expect(as(clinicA, (tx) => addNote(tx, asst, p1, "x"))).rejects.toBeInstanceOf(ForbiddenError);
    expect((await as(clinicA, (tx) => addNote(tx, own, p2, "ملاحظة المالك"))).ok).toBe(true);
  });

  it("keeps one visit per patient, practitioner and day", async () => {
    await as(clinicA, (tx) => addNote(tx, docA, p1, "ثانية"));
    const rows = await owner
      .select()
      .from(visits)
      .where(sql`patient_id = ${p1} and practitioner_id = ${ids.docA}`);
    expect(rows).toHaveLength(1);
  });

  it("edits a draft only as its author, then signing locks it for good", async () => {
    expect(await as(clinicA, (tx) => updateNote(tx, own, noteId, "تعديل المالك"))).toEqual({
      ok: false,
      error: "not_author",
    });
    expect(await as(clinicA, (tx) => updateNote(tx, docA, noteId, "شكوى من ألم شديد"))).toEqual({
      ok: true,
      id: noteId,
    });
    expect(await as(clinicA, (tx) => updateNote(tx, docA, noteId, "  "))).toEqual({
      ok: false,
      error: "empty",
    });
    expect(await as(clinicA, (tx) => signNote(tx, own, noteId))).toEqual({ ok: false, error: "not_author" });
    expect(await as(clinicA, (tx) => signNote(tx, docA, noteId))).toEqual({ ok: true, id: noteId });
    expect(await as(clinicA, (tx) => updateNote(tx, docA, noteId, "بعد التوقيع"))).toEqual({
      ok: false,
      error: "signed",
    });
    expect(await as(clinicA, (tx) => signNote(tx, docA, noteId))).toEqual({ ok: false, error: "signed" });
    // Even straight SQL as the app role can't touch a signed note.
    await expect(
      as(clinicA, (tx) =>
        tx
          .update(clinicalNotes)
          .set({ body: "سري" })
          .where(sql`id = ${noteId}`),
      ),
    ).rejects.toThrow();
  });

  it("amends a signed note with a new signed row and leaves the original untouched", async () => {
    expect(await as(clinicA, (tx) => amendNote(tx, docA, noteId, "تصحيح"))).toMatchObject({ ok: true });
    const [orig] = await owner
      .select()
      .from(clinicalNotes)
      .where(sql`id = ${noteId}`);
    expect(orig.body).toBe("شكوى من ألم شديد");
    const amendments = await owner
      .select()
      .from(clinicalNotes)
      .where(sql`amends_note_id = ${noteId}`);
    expect(amendments).toHaveLength(1);
    expect(amendments[0].signedAt).not.toBeNull();
    const draft = await as(clinicA, (tx) => addNote(tx, docA, p1, "مسودة"));
    if (!draft.ok) throw new Error("setup");
    expect(await as(clinicA, (tx) => amendNote(tx, docA, draft.id, "x"))).toEqual({
      ok: false,
      error: "not_signed",
    });
  });

  it("orders: the doctor requests, the receptionist uploads the result but can't view it", async () => {
    const o = await as(clinicA, (tx) =>
      createOrder(tx, docA, {
        patientId: p1,
        type: "lab",
        name: "تحليل دم",
        dueAt: new Date("2020-01-01T00:00:00Z"),
      }),
    );
    if (!o.ok) throw new Error("setup");
    orderId = o.id;
    await expect(
      as(clinicA, (tx) => createOrder(tx, rec, { patientId: p1, type: "lab", name: "x" })),
    ).rejects.toBeInstanceOf(ForbiddenError);

    // The receptionist sees which results are awaited (names only) …
    const pending = await as(clinicA, (tx) => pendingOrdersForUpload(tx, rec, p1));
    expect(pending.map((x) => x.name)).toEqual(["تحليل دم"]);
    await expect(as(clinicA, (tx) => pendingOrdersForUpload(tx, acc, p1))).rejects.toBeInstanceOf(
      ForbiddenError,
    );

    // … and uploads: limits first.
    const base = { patientId: p1, kind: "pdf" as const, orderId };
    expect(
      await as(clinicA, (tx) => requestUpload(tx, rec, { ...base, mime: "text/html", sizeBytes: 100 })),
    ).toEqual({ ok: false, error: "unsupported_type" });
    expect(
      await as(clinicA, (tx) =>
        requestUpload(tx, rec, { ...base, mime: "application/pdf", sizeBytes: 21 * 1024 * 1024 }),
      ),
    ).toEqual({ ok: false, error: "too_large" });
    // A plain patient file (no order) needs clinical write: refused for reception.
    await expect(
      as(clinicA, (tx) =>
        requestUpload(tx, rec, { patientId: p1, kind: "pdf", mime: "application/pdf", sizeBytes: 100 }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const up = await as(clinicA, (tx) =>
      requestUpload(tx, rec, { ...base, mime: "application/pdf", sizeBytes: 1234 }),
    );
    if (!up.ok) throw new Error("upload refused");
    resultFileId = up.fileId;
    expect(up.storageKey).toBe(`clinics/${clinicA}/patients/${p1}/pdf/${up.fileId}.pdf`);
    // Not downloadable until confirmed, and the size must match what storage holds.
    await expect(as(clinicA, (tx) => authorizeDownload(tx, docA, up.fileId))).resolves.toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await as(clinicA, (tx) => confirmUpload(tx, rec, up.fileId, 999))).toEqual({
      ok: false,
      error: "size_mismatch",
    });
    expect(await as(clinicA, (tx) => confirmUpload(tx, rec, up.fileId, 1234))).toEqual({ ok: true });
    const [order] = await owner
      .select()
      .from(orders)
      .where(sql`id = ${orderId}`);
    expect(order).toMatchObject({ status: "result_uploaded", resultFileId });
    // A second upload for the same order is refused.
    expect(
      await as(clinicA, (tx) => requestUpload(tx, rec, { ...base, mime: "application/pdf", sizeBytes: 10 })),
    ).toEqual({ ok: false, error: "invalid_state" });
  });

  it("downloads need permission and write an audit row; receptionists and doctors limited to own patients are refused", async () => {
    rememberGrants(ids.docB, { "clinical.view_edit": { level: "own" }, "orders.results": { level: "full" } });
    await expect(as(clinicA, (tx) => authorizeDownload(tx, rec, resultFileId))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(as(clinicA, (tx) => authorizeDownload(tx, docB, resultFileId))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    rememberGrants(ids.docB, null);
    await expect(as(clinicA, (tx) => authorizeDownload(tx, acc, resultFileId))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    const ok = await as(clinicA, (tx) => authorizeDownload(tx, docA, resultFileId));
    expect(ok).toMatchObject({ ok: true, mime: "application/pdf" });
    const views = await owner
      .select()
      .from(auditLog)
      .where(sql`action = 'file.view' and entity_id = ${resultFileId}`);
    expect(views).toHaveLength(1);
    expect(views[0]).toMatchObject({ actorRole: "doctor", patientId: p1 });
  });

  it("reviewing needs an uploaded result and write access", async () => {
    const fresh = await as(clinicA, (tx) =>
      createOrder(tx, docA, { patientId: p1, type: "imaging", name: "أشعة" }),
    );
    if (!fresh.ok) throw new Error("setup");
    expect(await as(clinicA, (tx) => reviewOrder(tx, docA, fresh.id))).toEqual({
      ok: false,
      error: "invalid_state",
    });
    await expect(as(clinicA, (tx) => reviewOrder(tx, rec, orderId))).rejects.toBeInstanceOf(ForbiddenError);
    expect(await as(clinicA, (tx) => reviewOrder(tx, docA, orderId))).toEqual({ ok: true, id: orderId });
    const [done] = await owner
      .select()
      .from(orders)
      .where(sql`id = ${orderId}`);
    expect(done).toMatchObject({ status: "reviewed", reviewedBy: ids.docA });
  });

  it("the record shows orders and files only to roles that may see results, and audits the view", async () => {
    const asDoc = await as(clinicA, (tx) => getRecord(tx, docA, p1));
    expect(asDoc?.orders.length).toBe(2);
    expect(asDoc?.files).toHaveLength(1);
    const views = await owner
      .select()
      .from(auditLog)
      .where(sql`action = 'patient.record.view' and clinic_id = ${clinicA}`);
    expect(views.length).toBeGreaterThan(0);
  });

  it("writes audit rows for note and order events (ids only)", async () => {
    const actions = new Set(
      (
        await owner
          .select()
          .from(auditLog)
          .where(sql`clinic_id = ${clinicA}`)
      ).map((r) => r.action),
    );
    for (const x of [
      "clinical.note.create",
      "clinical.note.update",
      "clinical.note.sign",
      "clinical.note.amend",
      "order.create",
      "order.review",
      "file.upload",
    ]) {
      expect(actions.has(x)).toBe(true);
    }
  });

  it("isolates clinics and never hard-deletes clinical rows", async () => {
    const b = actor("own", "owner", clinicB);
    for (const t of [visits, clinicalNotes, orders, files]) {
      expect(await as(clinicB, (tx) => tx.select().from(t))).toEqual([]);
      await expect(as(clinicA, (tx) => tx.delete(t))).rejects.toThrow();
    }
    expect(await as(clinicB, (tx) => getRecord(tx, b, p1))).toBeNull(); // RLS hides A's patient from B
    await expect(
      as(clinicB, (tx) =>
        tx
          .insert(visits)
          .values({ clinicId: clinicA, patientId: p1, practitionerId: ids.docA, date: "2030-01-06" }),
      ),
    ).rejects.toThrow();
  });

  it("refuses an upload that would pass the Basic plan's 25 GB, and keeps what is there", async () => {
    const GB = 1024 ** 3;
    await owner.insert(files).values({
      clinicId: clinicA,
      patientId: p1,
      kind: "other",
      storageKey: `quota-${clinicA}`,
      mime: "application/pdf",
      sizeBytes: 25 * GB - 1_000_000,
      uploadedBy: ids.own,
      uploadedAt: new Date(),
    });
    const small = await as(clinicA, (tx) =>
      requestUpload(tx, own, { patientId: p1, kind: "pdf", mime: "application/pdf", sizeBytes: 900 }),
    );
    expect(small.ok).toBe(true);
    const over = await as(clinicA, (tx) =>
      requestUpload(tx, own, { patientId: p1, kind: "pdf", mime: "application/pdf", sizeBytes: 5_000_000 }),
    );
    expect(over).toEqual({ ok: false, error: "quota_exceeded" });
    await owner.execute(sql`delete from files where storage_key = ${`quota-${clinicA}`}`);
  });

  it("counts what is really in storage: deleted files yes, abandoned uploads no, uploads in progress yes", async () => {
    const used = () => as(clinicA, (tx) => storageUsedBytes(tx));
    const before = await used();
    const beforeB = await as(clinicB, (tx) => storageUsedBytes(tx));
    const row = (tag: string, sizeBytes: number, extra: Partial<typeof files.$inferInsert>) => ({
      clinicId: clinicA,
      patientId: p1,
      kind: "photo" as const,
      storageKey: `use-${tag}-${clinicA}`,
      mime: "image/jpeg",
      sizeBytes,
      uploadedBy: ids.own,
      ...extra,
    });
    const long = new Date(Date.now() - 3_600_000);
    await owner
      .insert(files)
      .values([
        row("deleted", 1_000, { uploadedAt: long, deletedAt: new Date() }),
        row("abandoned", 20_000, { createdAt: long }),
        row("pending", 300, {}),
      ]);
    expect((await used()) - before).toBe(1_300);
    // Another clinic's files never count.
    expect(await as(clinicB, (tx) => storageUsedBytes(tx))).toBe(beforeB);
    await owner.execute(sql`delete from files where storage_key like ${`use-%-${clinicA}`}`);
  });

  it("gives each clinic its own folders, starting with one per kind; only the owner changes them", async () => {
    const start = await as(clinicA, (tx) => listFolders(tx, own));
    expect(start.map((f) => f.preset)).toEqual(["xray", "photo", "consent", "pdf", "other"]);
    // The other clinic has its own, separate list.
    const other = await as(clinicB, (tx) => listFolders(tx, { ...own, clinicId: clinicB }));
    expect(other.map((f) => f.id).some((id) => start.some((s) => s.id === id))).toBe(false);

    // A doctor may read the list (Files tab) but not change it.
    expect(await as(clinicA, (tx) => listFolders(tx, docA))).toHaveLength(5);
    await expect(as(clinicA, (tx) => saveFolder(tx, docA, { name: "تقارير" }))).rejects.toThrow(
      ForbiddenError,
    );
    await expect(as(clinicA, (tx) => saveFolder(tx, rec, { name: "تقارير" }))).rejects.toThrow(
      ForbiddenError,
    );

    const added = await as(clinicA, (tx) => saveFolder(tx, own, { name: "  تقارير   المختبر " }));
    if (!added.ok) throw new Error("setup");
    expect(await as(clinicA, (tx) => saveFolder(tx, own, { name: "   " }))).toEqual({
      ok: false,
      error: "invalid",
    });
    await as(clinicA, (tx) => saveFolder(tx, own, { id: start[0].id, name: "صور الأشعة" }));
    await as(clinicA, (tx) => moveFolder(tx, own, added.id, "up"));
    const now = await as(clinicA, (tx) => listFolders(tx, own));
    expect(now.map((f) => f.name ?? f.preset)).toEqual([
      "صور الأشعة",
      "photo",
      "consent",
      "pdf",
      "تقارير المختبر",
      "other",
    ]);
  });

  it("uploads into a chosen folder, moves files between shown folders, and keeps files when a folder is hidden", async () => {
    const folders = await as(clinicA, (tx) => listFolders(tx, own));
    const lab = folders.find((f) => f.name === "تقارير المختبر")!;
    const photos = folders.find((f) => f.preset === "photo")!;
    const up = await as(clinicA, (tx) =>
      requestUpload(tx, own, {
        patientId: p1,
        kind: "xray",
        folderId: lab.id,
        mime: "image/png",
        sizeBytes: 700,
      }),
    );
    if (!up.ok) throw new Error("setup");
    // The kind comes from the folder (a clinic folder is "other"), never from what the browser claimed.
    expect(up.storageKey).toBe(`clinics/${clinicA}/patients/${p1}/other/${up.fileId}.png`);
    const [row] = await owner
      .select()
      .from(files)
      .where(sql`id = ${up.fileId}`);
    expect(row.folderId).toBe(lab.id);
    expect(folderOf(row, folders)).toBe(lab.id);
    // An older file with no folder shows in its kind's starting folder.
    expect(folderOf({ folderId: null, kind: "photo" }, folders)).toBe(photos.id);

    // Moving: anyone who may write the record; a receptionist may not.
    await expect(as(clinicA, (tx) => moveFile(tx, rec, up.fileId, photos.id))).rejects.toThrow(
      ForbiddenError,
    );
    expect(await as(clinicA, (tx) => moveFile(tx, docA, up.fileId, photos.id))).toEqual({
      ok: true,
      id: up.fileId,
    });

    // Hidden: no uploads or moves into it, but files already there stay in it.
    await as(clinicA, (tx) => moveFile(tx, own, up.fileId, lab.id));
    await as(clinicA, (tx) => setFolderHidden(tx, own, lab.id, true));
    expect(
      await as(clinicA, (tx) =>
        requestUpload(tx, own, {
          patientId: p1,
          kind: "pdf",
          folderId: lab.id,
          mime: "application/pdf",
          sizeBytes: 5,
        }),
      ),
    ).toEqual({ ok: false, error: "not_found" });
    expect(await as(clinicA, (tx) => moveFile(tx, own, up.fileId, lab.id))).toEqual({
      ok: false,
      error: "not_found",
    });
    const after = await as(clinicA, (tx) => listFolders(tx, own));
    expect(after.find((f) => f.id === lab.id)?.hidden).toBe(true);
    const [still] = await owner
      .select()
      .from(files)
      .where(sql`id = ${up.fileId}`);
    expect(folderOf(still, after)).toBe(lab.id);
    await as(clinicA, (tx) => setFolderHidden(tx, own, lab.id, false));

    // Another clinic's folder can never be used.
    const otherFolder = (await as(clinicB, (tx) => listFolders(tx, { ...own, clinicId: clinicB })))[0];
    expect(
      await as(clinicA, (tx) =>
        requestUpload(tx, own, {
          patientId: p1,
          kind: "photo",
          folderId: otherFolder.id,
          mime: "image/png",
          sizeBytes: 5,
        }),
      ),
    ).toEqual({ ok: false, error: "not_found" });
    await owner.execute(sql`delete from files where id = ${up.fileId}`);
  });

  it("never hides the last shown folder", async () => {
    const folders = await as(clinicB, (tx) => listFolders(tx, { ...own, clinicId: clinicB }));
    const ownB = { ...own, clinicId: clinicB };
    for (const f of folders.slice(1)) await as(clinicB, (tx) => setFolderHidden(tx, ownB, f.id, true));
    await expect(as(clinicB, (tx) => setFolderHidden(tx, ownB, folders[0].id, true))).rejects.toThrow(
      "last_folder",
    );
    expect((await as(clinicB, (tx) => listFolders(tx, ownB))).filter((f) => !f.hidden)).toHaveLength(1);
  });

  it("puts each new patient file in its clinic's, patient's and kind's folder", async () => {
    const res = await as(clinicA, (tx) =>
      requestUpload(tx, own, { patientId: p1, kind: "xray", mime: "image/png", sizeBytes: 500 }),
    );
    if (!res.ok) throw new Error("setup");
    expect(res.storageKey).toBe(`clinics/${clinicA}/patients/${p1}/xray/${res.fileId}.png`);
  });

  describe("removing entries (soft, with a reason)", () => {
    let signedId = "";
    let amendId = "";
    let otherId = "";
    const reason = "أُدخلت للمريض الخطأ";

    beforeAll(async () => {
      const a = await as(clinicA, (tx) => addNote(tx, docA, p1, "للحذف"));
      if (!a.ok) throw new Error("setup");
      signedId = a.id;
      await as(clinicA, (tx) => signNote(tx, docA, signedId));
      const m = await as(clinicA, (tx) => amendNote(tx, docA, signedId, "تصحيح"));
      if (!m.ok) throw new Error("setup");
      amendId = m.id;
      const b = await as(clinicA, (tx) => addNote(tx, docA, p1, "أخرى"));
      if (!b.ok) throw new Error("setup");
      otherId = b.id;
    });

    it("shows «حذف» only to the author and the owner", async () => {
      expect(await as(clinicA, (tx) => removableIds(tx, docB, "note", [signedId, otherId], true))).toEqual(
        [],
      );
      expect(await as(clinicA, (tx) => removableIds(tx, docA, "note", [signedId], true))).toEqual([signedId]);
      expect(await as(clinicA, (tx) => removableIds(tx, own, "note", [signedId, otherId], true))).toEqual([
        signedId,
        otherId,
      ]);
      expect(await as(clinicA, (tx) => removableIds(tx, own, "note", [signedId], false))).toEqual([]);
    });

    it("refuses another doctor, and wants a reason", async () => {
      await expect(
        as(clinicA, (tx) => removeEntry(tx, docB, { kind: "note", id: signedId, reason })),
      ).rejects.toBeInstanceOf(ForbiddenError);
      expect(
        await as(clinicA, (tx) => removeEntry(tx, docA, { kind: "note", id: signedId, reason: "  " })),
      ).toEqual({ ok: false, error: "reason_required" });
    });

    it("the author removes a signed note: it and its correction leave the record, the text stays locked", async () => {
      expect(
        await as(clinicA, (tx) => removeEntry(tx, docA, { kind: "note", id: signedId, reason })),
      ).toEqual({
        ok: true,
      });
      const record = await as(clinicA, (tx) => getRecord(tx, docA, p1));
      expect(record?.notes.map((n) => n.id)).not.toContain(signedId);
      expect(record?.notes.map((n) => n.id)).not.toContain(amendId);
      await expect(
        as(clinicA, (tx) => tx.execute(sql`update clinical_notes set body = 'x' where id = ${signedId}`)),
      ).rejects.toThrow();
      expect(await as(clinicA, (tx) => removeEntry(tx, own, { kind: "note", id: signedId, reason }))).toEqual(
        {
          ok: false,
          error: "already_removed",
        },
      );
      // The reason is on the row only, never in the audit log.
      const [log] = await owner
        .select()
        .from(auditLog)
        .where(sql`action = 'record.remove' and entity_id = ${signedId}`);
      expect(log.reason).toBeNull();
    });

    it("only the owner sees removed entries and brings them back, with the correction", async () => {
      expect(await as(clinicA, (tx) => listRemoved(tx, docA, p1, ["note"]))).toEqual([]);
      const removed = await as(clinicA, (tx) => listRemoved(tx, own, p1, ["note"]));
      expect(removed.map((r) => [r.id, r.reason])).toEqual([[signedId, reason]]);
      await expect(
        as(clinicA, (tx) => restoreEntry(tx, docA, { kind: "note", id: signedId })),
      ).rejects.toBeInstanceOf(ForbiddenError);
      expect(await as(clinicA, (tx) => restoreEntry(tx, own, { kind: "note", id: signedId }))).toEqual({
        ok: true,
      });
      const record = await as(clinicA, (tx) => getRecord(tx, docA, p1));
      expect(record?.notes.map((n) => n.id)).toEqual(expect.arrayContaining([signedId, amendId]));
    });

    it("the owner removes anyone's entry; another clinic can't reach it", async () => {
      expect(await as(clinicA, (tx) => removeEntry(tx, own, { kind: "note", id: otherId, reason }))).toEqual({
        ok: true,
      });
      const ownB = actor("own", "owner", clinicB);
      expect(
        await as(clinicB, (tx) => removeEntry(tx, ownB, { kind: "note", id: signedId, reason })),
      ).toEqual({ ok: false, error: "not_found" });
    });
  });
});
