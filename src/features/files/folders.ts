import { and, asc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { audit } from "@/server/audit";
import type { Tx } from "@/server/db";
import { FILE_KINDS, type FileKind, fileFolders, files } from "@/server/db/schema";
import { can, grantOf } from "@/server/permissions/can";
import { ForbiddenError } from "@/server/permissions/errors";
import type { RoleKey } from "@/server/permissions/matrix";
import { assertClinical, shownFolder } from "@/features/clinical/service";

/**
 * The clinic's folders for patient files (docs/DOMAIN.md › Files and folders). The owner (`settings.manage`) adds,
 * renames, reorders, hides and brings back folders; staff who write a patient's record upload into a shown folder
 * and move files between shown folders. Folders are only how files are sorted on screen: storage keys use ids, never
 * a folder or its name, so renaming moves nothing.
 */

export type Actor = { clinicId: string; userId: string; memberId: string; role: RoleKey };
export type Folder = { id: string; preset: FileKind | null; name: string | null; hidden: boolean };
export type FolderResult = { ok: true; id: string } | { ok: false; error: "not_found" | "invalid" };

const asMember = (a: Actor) => ({ id: a.memberId, role: a.role });
const base = (a: Actor) => ({ clinicId: a.clinicId, actorUserId: a.userId, actorRole: a.role });
const MAX_FOLDERS = 40;

function assertOwner(a: Actor) {
  if (!can(asMember(a), "settings.manage")) throw new ForbiddenError();
}

/** A folder name: trimmed, spaces collapsed, 1–40 characters. */
export function cleanFolderName(input: string): string | null {
  const v = input.trim().replace(/\s+/g, " ");
  return v.length >= 1 && v.length <= 40 ? v : null;
}

/**
 * Every folder of the clinic in its order, hidden ones included (flagged), so files in a hidden folder still show in
 * it. A clinic starts with one folder per file kind, written the first time anyone reads the list.
 * Who may read: anyone with a clinical grant (the Files tab) or the owner (Settings).
 */
export async function listFolders(tx: Tx, a: Actor): Promise<Folder[]> {
  if (!grantOf(asMember(a), "clinical.view_edit") && !can(asMember(a), "settings.manage"))
    throw new ForbiddenError();
  const any = await tx.select({ id: fileFolders.id }).from(fileFolders).limit(1);
  if (any.length === 0)
    await tx
      .insert(fileFolders)
      .values(FILE_KINDS.map((preset, i) => ({ clinicId: a.clinicId, preset, sort: i })))
      .onConflictDoNothing();
  const rows = await tx.select().from(fileFolders).orderBy(asc(fileFolders.sort), asc(fileFolders.createdAt));
  return rows.map((r) => ({ id: r.id, preset: r.preset, name: r.name, hidden: Boolean(r.hiddenAt) }));
}

/** The folder a file shows in: its own, or the starting folder of its kind (older files, results, photos). */
export function folderOf(
  file: { folderId: string | null; kind: FileKind },
  folders: Folder[],
): string | null {
  if (file.folderId && folders.some((f) => f.id === file.folderId)) return file.folderId;
  return (
    folders.find((f) => f.preset === file.kind)?.id ?? folders.find((f) => f.preset === "other")?.id ?? null
  );
}

/** Adds a folder (no `id`, at the end) or renames one. Owner only. */
export async function saveFolder(
  tx: Tx,
  a: Actor,
  input: { id?: string; name: string },
): Promise<FolderResult> {
  assertOwner(a);
  const name = cleanFolderName(input.name);
  if (!name) return { ok: false, error: "invalid" };
  let id = input.id;
  if (id) {
    const [row] = await tx
      .update(fileFolders)
      .set({ name, updatedAt: new Date() })
      .where(eq(fileFolders.id, id))
      .returning({ id: fileFolders.id });
    if (!row) return { ok: false, error: "not_found" };
  } else {
    await listFolders(tx, a); // the starting folders come first
    const [r] = await tx
      .select({
        n: sql<number>`count(*)::int`,
        next: sql<number>`coalesce(max(${fileFolders.sort}), -1) + 1`,
      })
      .from(fileFolders);
    if (r.n >= MAX_FOLDERS) return { ok: false, error: "invalid" };
    const [row] = await tx
      .insert(fileFolders)
      .values({ clinicId: a.clinicId, name, sort: r.next, createdBy: a.memberId })
      .returning({ id: fileFolders.id });
    id = row.id;
  }
  await audit(tx, { ...base(a), action: "file_folder.save", entity: "file_folder", entityId: id });
  return { ok: true, id };
}

/** Hides a folder (off the upload buttons; its files stay in it) or brings it back. Owner only. */
export async function setFolderHidden(tx: Tx, a: Actor, id: string, hidden: boolean): Promise<FolderResult> {
  assertOwner(a);
  const [row] = await tx
    .update(fileFolders)
    .set({ hiddenAt: hidden ? new Date() : null, updatedAt: new Date() })
    .where(
      and(eq(fileFolders.id, id), hidden ? isNull(fileFolders.hiddenAt) : isNotNull(fileFolders.hiddenAt)),
    )
    .returning({ id: fileFolders.id });
  if (!row) return { ok: false, error: "not_found" };
  // A clinic always keeps at least one folder to upload into.
  if (hidden) {
    const [shown] = await tx
      .select({ id: fileFolders.id })
      .from(fileFolders)
      .where(isNull(fileFolders.hiddenAt));
    if (!shown) throw new FolderRuleError();
  }
  await audit(tx, {
    ...base(a),
    action: hidden ? "file_folder.hide" : "file_folder.show",
    entity: "file_folder",
    entityId: id,
  });
  return { ok: true, id };
}

/** Thrown inside the transaction so it rolls back; the action turns it into `last_folder`. */
export class FolderRuleError extends Error {
  constructor() {
    super("last_folder");
  }
}

/** Moves a folder one place up or down the list. Owner only. */
export async function moveFolder(tx: Tx, a: Actor, id: string, dir: "up" | "down"): Promise<FolderResult> {
  assertOwner(a);
  const list = await listFolders(tx, a);
  const i = list.findIndex((f) => f.id === id);
  if (i < 0) return { ok: false, error: "not_found" };
  const j = dir === "up" ? i - 1 : i + 1;
  if (j < 0 || j >= list.length) return { ok: true, id };
  [list[i], list[j]] = [list[j], list[i]];
  // Rewrite the order 0..n so ties from older data never block a move.
  for (const [k, f] of list.entries())
    await tx.update(fileFolders).set({ sort: k }).where(eq(fileFolders.id, f.id));
  await audit(tx, { ...base(a), action: "file_folder.order", entity: "file_folder", entityId: id });
  return { ok: true, id };
}

/** Files a patient's file in another shown folder. Anyone who may write that patient's record. */
export async function moveFile(tx: Tx, a: Actor, fileId: string, folderId: string): Promise<FolderResult> {
  const [file] = await tx
    .select({ id: files.id, patientId: files.patientId })
    .from(files)
    .where(and(eq(files.id, fileId), isNull(files.deletedAt)));
  if (!file?.patientId) return { ok: false, error: "not_found" };
  await assertClinical(tx, a, file.patientId, "write");
  if (!(await shownFolder(tx, folderId))) return { ok: false, error: "not_found" };
  await tx.update(files).set({ folderId, updatedAt: new Date() }).where(eq(files.id, fileId));
  await audit(tx, {
    ...base(a),
    action: "file.move",
    entity: "file",
    entityId: fileId,
    patientId: file.patientId,
  });
  return { ok: true, id: fileId };
}
