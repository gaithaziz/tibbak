import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { audit } from "@/server/audit";
import type { Tx } from "@/server/db";
import {
  appointments,
  clinicalNotes,
  clinics,
  fileFolders,
  files,
  members,
  orders,
  patients,
  users,
  visits,
  type FileKind,
  type OrderType,
} from "@/server/db/schema";
import { dateKeyOf } from "@/lib/tz";
import { isPhotoArea } from "@/features/body/regions";
import { ALLOWED_MIME, patientFileKey } from "@/server/storage";
import { can, grantOf } from "@/server/permissions/can";
import type { RoleKey } from "@/server/permissions/matrix";
import { uuidv7 } from "@/server/db/uuid";
import { storageUsedBytes } from "@/features/subscription/storage-use";
import { exceedsQuota } from "./quota";
import { maxBytesFor } from "./rules";

export type Actor = { clinicId: string; userId: string; memberId: string; role: RoleKey };

import { ForbiddenError } from "@/server/permissions/errors";

export { ForbiddenError };

const asMember = (a: Actor) => ({ id: a.memberId, role: a.role });
const base = (a: Actor) => ({ clinicId: a.clinicId, actorUserId: a.userId, actorRole: a.role });

/** "Own patients": the practitioner has at least one appointment or visit with them (docs/DOMAIN.md). */
async function ownsPatient(tx: Tx, memberId: string, patientId: string): Promise<boolean> {
  const [appt] = await tx
    .select({ id: appointments.id })
    .from(appointments)
    .where(
      and(
        eq(appointments.patientId, patientId),
        eq(appointments.practitionerId, memberId),
        isNull(appointments.deletedAt),
      ),
    )
    .limit(1);
  if (appt) return true;
  const [visit] = await tx
    .select({ id: visits.id })
    .from(visits)
    .where(
      and(eq(visits.patientId, patientId), eq(visits.practitionerId, memberId), isNull(visits.deletedAt)),
    )
    .limit(1);
  return Boolean(visit);
}

/** Can this actor read (or write) the patient's clinical record? Combines the grant and the "own" scope. */
export async function clinicalAccess(
  tx: Tx,
  a: Actor,
  patientId: string,
  mode: "read" | "write",
): Promise<boolean> {
  const grant = grantOf(asMember(a), "clinical.view_edit");
  if (!grant) return false;
  if (grant.level === "full") return true;
  if (grant.level === "read") return mode === "read";
  if (grant.level === "own") return ownsPatient(tx, a.memberId, patientId);
  return false;
}

export async function assertClinical(tx: Tx, a: Actor, patientId: string, mode: "read" | "write") {
  if (!(await clinicalAccess(tx, a, patientId, mode))) throw new ForbiddenError();
}

export async function livePatient(tx: Tx, patientId: string) {
  const [p] = await tx
    .select({
      id: patients.id,
      nameAr: patients.nameAr,
      nameEn: patients.nameEn,
      fileNo: patients.fileNo,
      alerts: patients.alerts,
      phone: patients.phone,
      insurance: patients.insurance,
      emergencyContact: patients.emergencyContact,
      dob: patients.dob,
      sex: patients.sex,
    })
    .from(patients)
    .where(and(eq(patients.id, patientId), isNull(patients.deletedAt)));
  return p ?? null;
}

// ───────────────────────── notes ─────────────────────────

export async function todaysVisit(tx: Tx, a: Actor, patientId: string, now: Date): Promise<string> {
  const date = dateKeyOf(now);
  await tx
    .insert(visits)
    .values({ clinicId: a.clinicId, patientId, practitionerId: a.memberId, date, createdBy: a.memberId })
    .onConflictDoNothing({ target: [visits.clinicId, visits.patientId, visits.practitionerId, visits.date] });
  const [visit] = await tx
    .select({ id: visits.id })
    .from(visits)
    .where(
      and(eq(visits.patientId, patientId), eq(visits.practitionerId, a.memberId), eq(visits.date, date)),
    );
  return visit.id;
}

export type NoteResult =
  | { ok: true; id: string }
  | { ok: false; error: "not_found" | "empty" | "signed" | "not_author" | "not_signed" };

/** Adds a draft note to today's visit (created on first use). */
export async function addNote(
  tx: Tx,
  a: Actor,
  patientId: string,
  body: string,
  now = new Date(),
): Promise<NoteResult> {
  await assertClinical(tx, a, patientId, "write");
  if (!(await livePatient(tx, patientId))) return { ok: false, error: "not_found" };
  const text = body.trim();
  if (!text) return { ok: false, error: "empty" };
  const visitId = await todaysVisit(tx, a, patientId, now);
  const [row] = await tx
    .insert(clinicalNotes)
    .values({ clinicId: a.clinicId, visitId, patientId, authorId: a.memberId, body: text })
    .returning({ id: clinicalNotes.id });
  await audit(tx, {
    ...base(a),
    action: "clinical.note.create",
    entity: "clinical_note",
    entityId: row.id,
    patientId,
  });
  return { ok: true, id: row.id };
}

async function loadNote(tx: Tx, id: string) {
  const [n] = await tx
    .select()
    .from(clinicalNotes)
    .where(and(eq(clinicalNotes.id, id), isNull(clinicalNotes.deletedAt)));
  return n ?? null;
}

export async function updateNote(tx: Tx, a: Actor, id: string, body: string): Promise<NoteResult> {
  const note = await loadNote(tx, id);
  if (!note) return { ok: false, error: "not_found" };
  await assertClinical(tx, a, note.patientId, "write");
  if (note.authorId !== a.memberId) return { ok: false, error: "not_author" };
  if (note.signedAt) return { ok: false, error: "signed" };
  const text = body.trim();
  if (!text) return { ok: false, error: "empty" };
  await tx.update(clinicalNotes).set({ body: text }).where(eq(clinicalNotes.id, id));
  await audit(tx, {
    ...base(a),
    action: "clinical.note.update",
    entity: "clinical_note",
    entityId: id,
    patientId: note.patientId,
  });
  return { ok: true, id };
}

/** Signing locks the note (the database refuses later edits too). Only its author can sign. */
export async function signNote(tx: Tx, a: Actor, id: string, now = new Date()): Promise<NoteResult> {
  const note = await loadNote(tx, id);
  if (!note) return { ok: false, error: "not_found" };
  await assertClinical(tx, a, note.patientId, "write");
  if (note.authorId !== a.memberId) return { ok: false, error: "not_author" };
  if (note.signedAt) return { ok: false, error: "signed" };
  await tx.update(clinicalNotes).set({ signedAt: now }).where(eq(clinicalNotes.id, id));
  await audit(tx, {
    ...base(a),
    action: "clinical.note.sign",
    entity: "clinical_note",
    entityId: id,
    patientId: note.patientId,
  });
  return { ok: true, id };
}

/** A correction to a signed note: a new, already signed row that points at the original. */
export async function amendNote(
  tx: Tx,
  a: Actor,
  id: string,
  body: string,
  now = new Date(),
): Promise<NoteResult> {
  const original = await loadNote(tx, id);
  if (!original) return { ok: false, error: "not_found" };
  await assertClinical(tx, a, original.patientId, "write");
  if (!original.signedAt) return { ok: false, error: "not_signed" };
  const text = body.trim();
  if (!text) return { ok: false, error: "empty" };
  const [row] = await tx
    .insert(clinicalNotes)
    .values({
      clinicId: a.clinicId,
      visitId: original.visitId,
      patientId: original.patientId,
      authorId: a.memberId,
      body: text,
      amendsNoteId: original.id,
      signedAt: now,
    })
    .returning({ id: clinicalNotes.id });
  await audit(tx, {
    ...base(a),
    action: "clinical.note.amend",
    entity: "clinical_note",
    entityId: row.id,
    patientId: original.patientId,
  });
  return { ok: true, id: row.id };
}

// ───────────────────────── orders (tests) ─────────────────────────

export type OrderResult =
  { ok: true; id: string } | { ok: false; error: "not_found" | "invalid_state" | "empty" };

export async function createOrder(
  tx: Tx,
  a: Actor,
  input: { patientId: string; type: OrderType; name: string; dueAt?: Date | null },
): Promise<OrderResult> {
  await assertClinical(tx, a, input.patientId, "write");
  if (!(await livePatient(tx, input.patientId))) return { ok: false, error: "not_found" };
  const name = input.name.trim();
  if (!name) return { ok: false, error: "empty" };
  const [row] = await tx
    .insert(orders)
    .values({
      clinicId: a.clinicId,
      patientId: input.patientId,
      type: input.type,
      name,
      dueAt: input.dueAt ?? null,
      requestedBy: a.memberId,
    })
    .returning({ id: orders.id });
  await audit(tx, {
    ...base(a),
    action: "order.create",
    entity: "order",
    entityId: row.id,
    patientId: input.patientId,
  });
  return { ok: true, id: row.id };
}

/** Marks a result as reviewed by the practitioner (needs write access to the record). */
export async function reviewOrder(tx: Tx, a: Actor, id: string, now = new Date()): Promise<OrderResult> {
  const [order] = await tx
    .select()
    .from(orders)
    .where(and(eq(orders.id, id), isNull(orders.deletedAt)));
  if (!order) return { ok: false, error: "not_found" };
  await assertClinical(tx, a, order.patientId, "write");
  if (order.status !== "result_uploaded") return { ok: false, error: "invalid_state" };
  await tx
    .update(orders)
    .set({ status: "reviewed", reviewedBy: a.memberId, reviewedAt: now })
    .where(eq(orders.id, id));
  await audit(tx, {
    ...base(a),
    action: "order.review",
    entity: "order",
    entityId: id,
    patientId: order.patientId,
  });
  return { ok: true, id };
}

/**
 * Orders still waiting for a result: names and due dates only, so roles that may *upload* results
 * (the receptionist: `orders.results` = upload only) can attach one. They never see results.
 */
export async function pendingOrdersForUpload(tx: Tx, a: Actor, patientId: string) {
  if (!grantOf(asMember(a), "orders.results")) throw new ForbiddenError();
  return tx
    .select({
      id: orders.id,
      name: orders.name,
      type: orders.type,
      dueAt: orders.dueAt,
      status: orders.status,
    })
    .from(orders)
    .where(
      and(
        eq(orders.patientId, patientId),
        isNull(orders.deletedAt),
        inArray(orders.status, ["requested", "scheduled"]),
      ),
    )
    .orderBy(asc(orders.createdAt));
}

// ───────────────────────── files ─────────────────────────

export type UploadRequest = {
  patientId: string;
  kind: FileKind;
  mime: string;
  sizeBytes: number;
  originalName?: string | null;
  /** Attach as the result of this order. */
  orderId?: string | null;
  tooth?: string | null;
  /** Body region of a progress photo (src/features/body/regions.ts). */
  region?: string | null;
  /** The clinic folder it goes in (Files tab). Its kind then comes from the folder, not from `kind`. */
  folderId?: string | null;
};

export type UploadResult =
  | { ok: true; fileId: string; storageKey: string }
  | { ok: false; error: "unsupported_type" | "too_large" | "quota_exceeded" | "not_found" | "invalid_state" };

/** Creates the file record (pending until confirmed) and its storage key. Checks the permission first. */
/** A shown (not hidden) folder of the clinic, for an upload or a move (src/features/files/folders.ts). */
export async function shownFolder(tx: Tx, id: string) {
  const [row] = await tx
    .select({ id: fileFolders.id, preset: fileFolders.preset })
    .from(fileFolders)
    .where(and(eq(fileFolders.id, id), isNull(fileFolders.hiddenAt)));
  return row ?? null;
}

/** The kind a file uploaded into a folder gets: the folder's own kind; a PDF elsewhere is a PDF; else "other". */
export function kindForFolder(preset: FileKind | null, mime: string): FileKind {
  if (mime === "application/pdf" && preset !== "xray" && preset !== "consent") return "pdf";
  return preset ?? "other";
}

export async function requestUpload(tx: Tx, a: Actor, request: UploadRequest): Promise<UploadResult> {
  let input = request;
  if (request.folderId) {
    // Order results and progress photos never come with a folder; their own tabs file them by kind.
    if (request.orderId) return { ok: false, error: "not_found" };
    const folder = await shownFolder(tx, request.folderId);
    if (!folder) return { ok: false, error: "not_found" };
    input = { ...request, kind: kindForFolder(folder.preset, request.mime), region: null };
  }
  if (!ALLOWED_MIME.includes(input.mime)) return { ok: false, error: "unsupported_type" };
  if (
    !Number.isInteger(input.sizeBytes) ||
    input.sizeBytes <= 0 ||
    input.sizeBytes > maxBytesFor(input.kind, input.mime)
  ) {
    return { ok: false, error: "too_large" };
  }
  if (input.orderId) {
    // Result files: orders.results with "upload" (the receptionist may; doctors and others too).
    if (!can(asMember(a), "orders.results", { mode: "upload" })) throw new ForbiddenError();
    const grant = grantOf(asMember(a), "clinical.view_edit");
    if (grant?.level === "own" && !(await ownsPatient(tx, a.memberId, input.patientId)))
      throw new ForbiddenError();
    const [order] = await tx
      .select()
      .from(orders)
      .where(
        and(eq(orders.id, input.orderId), eq(orders.patientId, input.patientId), isNull(orders.deletedAt)),
      );
    if (!order) return { ok: false, error: "not_found" };
    if (order.status !== "requested" && order.status !== "scheduled")
      return { ok: false, error: "invalid_state" };
  } else {
    await assertClinical(tx, a, input.patientId, "write");
  }
  if (!(await livePatient(tx, input.patientId))) return { ok: false, error: "not_found" };

  // Plan storage (Basic 25 GB, Pro 100 GB). Exceeding it never deletes anything; it only refuses new uploads.
  const [clinic] = await tx
    .select({ plan: clinics.plan, storageLimitGb: clinics.storageLimitGb })
    .from(clinics)
    .where(eq(clinics.id, a.clinicId));
  const used = await storageUsedBytes(tx);
  if (clinic && exceedsQuota(clinic.plan, clinic.storageLimitGb, used, input.sizeBytes))
    return { ok: false, error: "quota_exceeded" };

  const fileId = uuidv7();
  const storageKey = patientFileKey(a.clinicId, input.patientId, input.kind, fileId, input.mime);
  await tx.insert(files).values({
    id: fileId,
    clinicId: a.clinicId,
    patientId: input.patientId,
    kind: input.kind,
    folderId: input.folderId ?? null,
    storageKey,
    mime: input.mime,
    sizeBytes: input.sizeBytes,
    originalName: input.originalName?.slice(0, 120) ?? null,
    tooth: input.tooth ?? null,
    region: input.kind === "photo" && input.region && isPhotoArea(input.region) ? input.region : null,
    uploadedBy: a.memberId,
  });
  if (input.orderId)
    await tx.update(orders).set({ resultFileId: fileId }).where(eq(orders.id, input.orderId));
  return { ok: true, fileId, storageKey };
}

export type ConfirmResult = { ok: true } | { ok: false; error: "not_found" | "size_mismatch" };

/** The browser finished the PUT. `actualSize` comes from the storage HEAD; a mismatch rejects the file. */
export async function confirmUpload(
  tx: Tx,
  a: Actor,
  fileId: string,
  actualSize: number | null,
  now = new Date(),
): Promise<ConfirmResult> {
  const [file] = await tx
    .select()
    .from(files)
    .where(and(eq(files.id, fileId), eq(files.uploadedBy, a.memberId), isNull(files.uploadedAt)));
  if (!file) return { ok: false, error: "not_found" };
  if (actualSize === null || actualSize !== file.sizeBytes) return { ok: false, error: "size_mismatch" };
  await tx.update(files).set({ uploadedAt: now }).where(eq(files.id, fileId));
  const [order] = await tx.select().from(orders).where(eq(orders.resultFileId, fileId));
  if (order) await tx.update(orders).set({ status: "result_uploaded" }).where(eq(orders.id, order.id));
  await audit(tx, {
    ...base(a),
    action: "file.upload",
    entity: "file",
    entityId: fileId,
    patientId: file.patientId ?? undefined,
  });
  return { ok: true };
}

export type DownloadAuth = { ok: true; storageKey: string; mime: string } | { ok: false; error: "not_found" };

/** Permission check + audit row, then the caller signs the URL. Result files need `orders.results` read. */
export async function authorizeDownload(tx: Tx, a: Actor, fileId: string): Promise<DownloadAuth> {
  const [file] = await tx
    .select()
    .from(files)
    .where(and(eq(files.id, fileId), isNull(files.deletedAt)));
  if (!file || !file.uploadedAt || !file.patientId) return { ok: false, error: "not_found" };
  const [asResult] = await tx.select({ id: orders.id }).from(orders).where(eq(orders.resultFileId, fileId));
  if (asResult) {
    if (!can(asMember(a), "orders.results", { mode: "read" })) throw new ForbiddenError();
    const grant = grantOf(asMember(a), "clinical.view_edit");
    if (grant?.level === "own" && !(await ownsPatient(tx, a.memberId, file.patientId)))
      throw new ForbiddenError();
  } else {
    await assertClinical(tx, a, file.patientId, "read");
  }
  await audit(tx, {
    ...base(a),
    action: "file.view",
    entity: "file",
    entityId: fileId,
    patientId: file.patientId,
  });
  return { ok: true, storageKey: file.storageKey, mime: file.mime };
}

// ───────────────────────── the record ─────────────────────────

export type RecordNote = {
  id: string;
  visitDate: string;
  body: string;
  authorId: string;
  authorName: string;
  signedAt: Date | null;
  amendsNoteId: string | null;
  createdAt: Date;
};

export async function getRecord(tx: Tx, a: Actor, patientId: string) {
  await assertClinical(tx, a, patientId, "read");
  const patient = await livePatient(tx, patientId);
  if (!patient) return null;

  const noteRows = await tx
    .select({
      id: clinicalNotes.id,
      body: clinicalNotes.body,
      authorId: clinicalNotes.authorId,
      authorName: users.name,
      signedAt: clinicalNotes.signedAt,
      amendsNoteId: clinicalNotes.amendsNoteId,
      createdAt: clinicalNotes.createdAt,
      visitDate: visits.date,
    })
    .from(clinicalNotes)
    .innerJoin(visits, eq(visits.id, clinicalNotes.visitId))
    .innerJoin(members, eq(members.id, clinicalNotes.authorId))
    .innerJoin(users, eq(users.id, members.userId))
    .where(and(eq(clinicalNotes.patientId, patientId), isNull(clinicalNotes.deletedAt)))
    .orderBy(desc(visits.date), asc(clinicalNotes.createdAt));

  const canSeeResults = can(asMember(a), "orders.results", { mode: "read" });
  const orderRows = canSeeResults
    ? await tx
        .select()
        .from(orders)
        .where(and(eq(orders.patientId, patientId), isNull(orders.deletedAt)))
        .orderBy(desc(orders.createdAt))
    : [];
  const fileRows = await tx
    .select({
      id: files.id,
      kind: files.kind,
      folderId: files.folderId,
      mime: files.mime,
      sizeBytes: files.sizeBytes,
      originalName: files.originalName,
      uploadedAt: files.uploadedAt,
    })
    .from(files)
    .where(and(eq(files.patientId, patientId), isNull(files.deletedAt), sql`${files.uploadedAt} is not null`))
    .orderBy(desc(files.uploadedAt));

  await audit(tx, {
    ...base(a),
    action: "patient.record.view",
    entity: "patient",
    entityId: patientId,
    patientId,
  });
  return { patient, notes: noteRows as RecordNote[], orders: orderRows, files: fileRows };
}

/** Whether the actor may see clinical content at all (for hiding UI; the server still checks per patient). */
export function hasClinicalGrant(a: Pick<Actor, "memberId" | "role">): boolean {
  return Boolean(grantOf({ id: a.memberId, role: a.role }, "clinical.view_edit"));
}
