import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import { audit } from "@/server/audit";
import type { Tx } from "@/server/db";
import {
  bodyFindings,
  members,
  users,
  clinicalNotes,
  dentalChartEntries,
  exerciseAssignments,
  files,
  formEntries,
  orders,
  planItems,
  trackedMeasurements,
  treatmentPlans,
} from "@/server/db/schema";
import { can } from "@/server/permissions/can";
import { ForbiddenError } from "@/server/permissions/errors";
import type { RoleKey } from "@/server/permissions/matrix";
import { clinicalAccess } from "@/features/clinical/service";

/**
 * Removing an entry from a patient's record (docs/DOMAIN.md › Removing record entries). Never a real delete: the row
 * gets `deleted_at`, `deleted_by` and a required reason, disappears from every screen, and is audited. Signed entries
 * may be removed too; the database still refuses any other change to them.
 *
 * Who: the owner (anyone holding `settings.manage`) removes anything; the author removes their own entry. Either way
 * they must be able to write that patient's record. Only the owner sees removed entries and brings them back.
 * Prescriptions keep their own void (src/features/prescriptions/service.ts).
 */

export const REMOVABLE = [
  "note",
  "form",
  "measurement",
  "exercise",
  "body_finding",
  "dental_finding",
  "plan",
  "plan_item",
  "order",
  "file",
] as const;
export type RemovableKind = (typeof REMOVABLE)[number];

export type Actor = { clinicId: string; userId: string; memberId: string; role: RoleKey; readOnly?: boolean };

type Spec = {
  table: PgTable;
  id: AnyPgColumn;
  patientId: AnyPgColumn;
  author: AnyPgColumn;
  deletedAt: AnyPgColumn;
};

const SPECS: Record<RemovableKind, Spec> = {
  note: {
    table: clinicalNotes,
    id: clinicalNotes.id,
    patientId: clinicalNotes.patientId,
    author: clinicalNotes.authorId,
    deletedAt: clinicalNotes.deletedAt,
  },
  form: {
    table: formEntries,
    id: formEntries.id,
    patientId: formEntries.patientId,
    author: formEntries.authorId,
    deletedAt: formEntries.deletedAt,
  },
  measurement: {
    table: trackedMeasurements,
    id: trackedMeasurements.id,
    patientId: trackedMeasurements.patientId,
    author: trackedMeasurements.createdBy,
    deletedAt: trackedMeasurements.deletedAt,
  },
  exercise: {
    table: exerciseAssignments,
    id: exerciseAssignments.id,
    patientId: exerciseAssignments.patientId,
    author: exerciseAssignments.createdBy,
    deletedAt: exerciseAssignments.deletedAt,
  },
  body_finding: {
    table: bodyFindings,
    id: bodyFindings.id,
    patientId: bodyFindings.patientId,
    author: bodyFindings.createdBy,
    deletedAt: bodyFindings.deletedAt,
  },
  dental_finding: {
    table: dentalChartEntries,
    id: dentalChartEntries.id,
    patientId: dentalChartEntries.patientId,
    author: dentalChartEntries.createdBy,
    deletedAt: dentalChartEntries.deletedAt,
  },
  plan: {
    table: treatmentPlans,
    id: treatmentPlans.id,
    patientId: treatmentPlans.patientId,
    author: treatmentPlans.createdBy,
    deletedAt: treatmentPlans.deletedAt,
  },
  plan_item: {
    table: planItems,
    id: planItems.id,
    patientId: planItems.patientId,
    author: planItems.createdBy,
    deletedAt: planItems.deletedAt,
  },
  order: {
    table: orders,
    id: orders.id,
    patientId: orders.patientId,
    author: orders.requestedBy,
    deletedAt: orders.deletedAt,
  },
  file: {
    table: files,
    id: files.id,
    patientId: files.patientId,
    author: files.uploadedBy,
    deletedAt: files.deletedAt,
  },
};

const asMember = (a: Actor) => ({ id: a.memberId, role: a.role, readOnly: a.readOnly });
const base = (a: Actor) => ({ clinicId: a.clinicId, actorUserId: a.userId, actorRole: a.role });

/** The owner (or a role with the settings permission): removes any entry and sees and restores removed ones. */
export function canManageRemovals(a: Actor): boolean {
  return can(asMember(a), "settings.manage", { mode: "write" });
}

/** For hiding the button: may this person remove an entry written by `authorId`? (The server checks again.) */
export function mayRemove(a: Actor, authorId: string | null, canWrite: boolean): boolean {
  return canWrite && (canManageRemovals(a) || (authorId !== null && authorId === a.memberId));
}

/**
 * Of these entries, the ones this person may remove (for showing «حذف»). One query per kind; the server checks
 * again on removal.
 */
export async function removableIds(
  tx: Tx,
  a: Actor,
  kind: RemovableKind,
  ids: string[],
  canWrite: boolean,
): Promise<string[]> {
  if (!canWrite || ids.length === 0) return [];
  if (canManageRemovals(a)) return ids;
  const s = SPECS[kind];
  const rows = (await tx
    .select({ id: s.id })
    .from(s.table)
    .where(and(inArray(s.id, ids), eq(s.author, a.memberId)))) as { id: string }[];
  return rows.map((r) => r.id);
}

export type RemoveResult =
  { ok: true } | { ok: false; error: "not_found" | "reason_required" | "already_removed" | "not_removed" };

async function load(tx: Tx, kind: RemovableKind, id: string) {
  const s = SPECS[kind];
  const [row] = await tx
    .select({ patientId: s.patientId, author: s.author, deletedAt: s.deletedAt })
    .from(s.table)
    .where(eq(s.id, id));
  return row as { patientId: string | null; author: string | null; deletedAt: Date | null } | undefined;
}

export async function removeEntry(
  tx: Tx,
  a: Actor,
  input: { kind: RemovableKind; id: string; reason: string },
  now = new Date(),
): Promise<RemoveResult> {
  const why = input.reason.trim().replace(/\s+/g, " ");
  if (!why || why.length > 200) return { ok: false, error: "reason_required" };
  const s = SPECS[input.kind];
  const row = await load(tx, input.kind, input.id);
  if (!row?.patientId) return { ok: false, error: "not_found" };
  const write = await clinicalAccess(tx, a, row.patientId, "write");
  if (!mayRemove(a, row.author, write)) throw new ForbiddenError();
  if (row.deletedAt) return { ok: false, error: "already_removed" };
  const removed = { deletedAt: now, deletedBy: a.memberId, deleteReason: why };
  await tx
    .update(s.table)
    .set(removed as never)
    .where(and(eq(s.id, input.id), isNull(s.deletedAt)));
  // A note's or form's corrections go with it, so none is left pointing at nothing.
  if (input.kind === "note")
    await tx
      .update(clinicalNotes)
      .set(removed)
      .where(and(eq(clinicalNotes.amendsNoteId, input.id), isNull(clinicalNotes.deletedAt)));
  if (input.kind === "form")
    await tx
      .update(formEntries)
      .set(removed)
      .where(and(eq(formEntries.amendsEntryId, input.id), isNull(formEntries.deletedAt)));
  // Readings a form put on the Progress chart go with the form.
  if (input.kind === "form")
    await tx
      .update(trackedMeasurements)
      .set(removed)
      .where(and(eq(trackedMeasurements.sourceEntryId, input.id), isNull(trackedMeasurements.deletedAt)));
  // The reason can describe the patient: it stays on the row, never in the audit log.
  await audit(tx, {
    ...base(a),
    action: "record.remove",
    entity: input.kind,
    entityId: input.id,
    patientId: row.patientId,
  });
  return { ok: true };
}

/** Brings a removed entry back. Owner only. */
export async function restoreEntry(
  tx: Tx,
  a: Actor,
  input: { kind: RemovableKind; id: string },
): Promise<RemoveResult> {
  if (!canManageRemovals(a)) throw new ForbiddenError();
  const s = SPECS[input.kind];
  const row = await load(tx, input.kind, input.id);
  if (!row?.patientId) return { ok: false, error: "not_found" };
  if (!(await clinicalAccess(tx, a, row.patientId, "write"))) throw new ForbiddenError();
  if (!row.deletedAt) return { ok: false, error: "not_removed" };
  const back = { deletedAt: null, deletedBy: null, deleteReason: null };
  await tx
    .update(s.table)
    .set(back as never)
    .where(and(eq(s.id, input.id), isNotNull(s.deletedAt)));
  // Corrections removed together with it come back with it.
  if (input.kind === "note")
    await tx
      .update(clinicalNotes)
      .set(back)
      .where(and(eq(clinicalNotes.amendsNoteId, input.id), eq(clinicalNotes.deletedAt, row.deletedAt)));
  if (input.kind === "form")
    await tx
      .update(formEntries)
      .set(back)
      .where(and(eq(formEntries.amendsEntryId, input.id), eq(formEntries.deletedAt, row.deletedAt)));
  if (input.kind === "form")
    await tx
      .update(trackedMeasurements)
      .set(back)
      .where(
        and(
          eq(trackedMeasurements.sourceEntryId, input.id),
          eq(trackedMeasurements.deletedAt, row.deletedAt),
        ),
      );
  await audit(tx, {
    ...base(a),
    action: "record.restore",
    entity: input.kind,
    entityId: input.id,
    patientId: row.patientId,
  });
  return { ok: true };
}

// ───────────────────────── what the owner sees ─────────────────────────

export type RemovedEntry = {
  kind: RemovableKind;
  id: string;
  /** A short name of what it was: the form's template, the tooth and finding, the file name… */
  label: string;
  removedAt: Date;
  reason: string;
  removedBy: string | null;
};

/**
 * A patient's removed entries of the given kinds, newest first, for the owner's «المحذوفة» filter. Empty for anyone
 * else: removed entries are never sent to other staff.
 */
export async function listRemoved(
  tx: Tx,
  a: Actor,
  patientId: string,
  kinds: readonly RemovableKind[],
): Promise<RemovedEntry[]> {
  if (!canManageRemovals(a) || kinds.length === 0) return [];
  const out: RemovedEntry[] = [];
  const by = new Map<string, string>();
  const who = async (id: string | null) => {
    if (!id) return null;
    if (!by.has(id)) {
      const [m] = await tx
        .select({ name: users.name })
        .from(members)
        .innerJoin(users, eq(users.id, members.userId))
        .where(eq(members.id, id));
      by.set(id, m?.name ?? "");
    }
    return by.get(id) || null;
  };
  for (const kind of kinds) {
    const s = SPECS[kind];
    const rows = (await tx
      .select()
      .from(s.table)
      .where(and(eq(s.patientId, patientId), isNotNull(s.deletedAt)))) as Record<string, unknown>[];
    for (const r of rows) {
      // A correction removed with its note or form is restored with it; it isn't listed on its own.
      // So is a reading that came from a removed form.
      if (
        (kind === "note" && r.amendsNoteId) ||
        (kind === "form" && r.amendsEntryId) ||
        (kind === "measurement" && r.sourceEntryId)
      )
        continue;
      out.push({
        kind,
        id: r.id as string,
        label: labelOf(kind, r),
        removedAt: r.deletedAt as Date,
        reason: (r.deleteReason as string | null) ?? "",
        removedBy: await who(r.deletedBy as string | null),
      });
    }
  }
  return out.sort((x, y) => y.removedAt.getTime() - x.removedAt.getTime());
}

const cut = (v: unknown, n = 60) => {
  const t = String(v ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
};

function labelOf(kind: RemovableKind, r: Record<string, unknown>): string {
  switch (kind) {
    case "note":
      return cut(r.body);
    case "form":
      return String(r.templateKey);
    case "measurement":
      return `${r.key} ${r.value}`;
    case "exercise":
      return cut(r.name);
    case "body_finding":
      return cut([r.region, r.note].filter(Boolean).join(" · "));
    case "dental_finding":
      return cut([r.tooth, r.conditionLabel ?? r.condition].filter(Boolean).join(" · "));
    case "plan":
      return cut(r.title);
    case "plan_item":
      return cut([r.tooth, r.description].filter(Boolean).join(" · "));
    case "order":
      return cut(r.name);
    case "file":
      return cut(r.originalName ?? r.kind);
  }
}
