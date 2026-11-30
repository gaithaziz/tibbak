import { and, asc, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { audit } from "@/server/audit";
import type { Tx } from "@/server/db";
import {
  dentalChartEntries,
  files,
  orders,
  patients,
  type ToothCondition,
  type ToothStatus,
} from "@/server/db/schema";
import { isDateKey } from "@/lib/tz";
import { can } from "@/server/permissions/can";
import { ForbiddenError } from "@/server/permissions/errors";
import type { RoleKey } from "@/server/permissions/matrix";
import { isValidTooth, SURFACES } from "./fdi";
import type { ChartEntry } from "./state";

export type Actor = { clinicId: string; userId: string; memberId: string; role: RoleKey };

export const CONDITIONS: ToothCondition[] = [
  "healthy",
  "decay",
  "filling",
  "crown",
  "root_canal",
  "missing",
  "implant",
];
export const STATUSES: ToothStatus[] = ["existing", "planned", "done"];

const asMember = (a: Actor) => ({ id: a.memberId, role: a.role });

export type EntryResult = { ok: true; id: string } | { ok: false; error: "not_found" | "invalid" };

export async function addChartEntry(
  tx: Tx,
  a: Actor,
  input: {
    patientId: string;
    tooth: number;
    surface: string | null;
    condition: ToothCondition;
    status: ToothStatus;
  },
): Promise<EntryResult> {
  if (!can(asMember(a), "chart.view_edit", { mode: "write" })) throw new ForbiddenError();
  if (!isValidTooth(input.tooth) || !CONDITIONS.includes(input.condition) || !STATUSES.includes(input.status))
    return { ok: false, error: "invalid" };
  if (input.surface !== null && !(SURFACES as readonly string[]).includes(input.surface))
    return { ok: false, error: "invalid" };
  // A missing tooth or an implant is about the whole tooth, never a single surface.
  if (input.surface !== null && ["missing", "implant", "crown", "root_canal"].includes(input.condition))
    return { ok: false, error: "invalid" };
  const [p] = await tx.select({ id: patients.id }).from(patients).where(eq(patients.id, input.patientId));
  if (!p) return { ok: false, error: "not_found" };
  const [row] = await tx
    .insert(dentalChartEntries)
    .values({
      clinicId: a.clinicId,
      patientId: input.patientId,
      tooth: input.tooth,
      surface: input.surface,
      condition: input.condition,
      status: input.status,
      createdBy: a.memberId,
    })
    .returning({ id: dentalChartEntries.id });
  await audit(tx, {
    clinicId: a.clinicId,
    actorUserId: a.userId,
    actorRole: a.role,
    action: "chart.entry.add",
    entity: "dental_chart_entry",
    entityId: row.id,
    patientId: input.patientId,
  });
  return { ok: true, id: row.id };
}

/** The whole log for a patient, oldest first. Reading needs the chart permission (reception has none). */
export async function listChartEntries(tx: Tx, a: Actor, patientId: string): Promise<ChartEntry[]> {
  if (!can(asMember(a), "chart.view_edit", { mode: "read" })) throw new ForbiddenError();
  const rows = await tx
    .select()
    .from(dentalChartEntries)
    .where(eq(dentalChartEntries.patientId, patientId))
    .orderBy(asc(dentalChartEntries.createdAt));
  return rows.map((r) => ({
    id: r.id,
    tooth: r.tooth,
    surface: r.surface,
    condition: r.condition,
    status: r.status,
    createdAt: r.createdAt,
  }));
}

const base = (a: Actor) => ({ clinicId: a.clinicId, actorUserId: a.userId, actorRole: a.role });

// ───────────────────────── X-rays and photos per tooth ─────────────────────────

export type ToothFile = { id: string; tooth: number; kind: string; name: string | null; createdAt: Date };

/** Files attached to a tooth (X-rays mostly), newest first. Opening one is audited like any file. */
export async function listToothFiles(tx: Tx, a: Actor, patientId: string): Promise<ToothFile[]> {
  if (!can(asMember(a), "chart.view_edit", { mode: "read" })) throw new ForbiddenError();
  const rows = await tx
    .select()
    .from(files)
    .where(
      and(
        eq(files.patientId, patientId),
        isNotNull(files.tooth),
        isNotNull(files.uploadedAt),
        isNull(files.deletedAt),
      ),
    )
    .orderBy(desc(files.createdAt));
  return rows.map((r) => ({
    id: r.id,
    tooth: r.tooth!,
    kind: r.kind,
    name: r.originalName,
    createdAt: r.createdAt,
  }));
}

// ───────────────────────── lab orders ─────────────────────────

export type LabOrder = {
  id: string;
  name: string;
  labName: string | null;
  tooth: number | null;
  dueAt: Date | null;
  sentOn: string | null;
  receivedOn: string | null;
  createdAt: Date;
};
export type LabResult =
  { ok: true; id: string } | { ok: false; error: "not_found" | "invalid" | "invalid_state" };

/** Lab work for a patient (a crown, a denture, a retainer), newest first. */
export async function listLabOrders(tx: Tx, a: Actor, patientId: string): Promise<LabOrder[]> {
  if (!can(asMember(a), "chart.view_edit", { mode: "read" })) throw new ForbiddenError();
  const rows = await tx
    .select()
    .from(orders)
    .where(and(eq(orders.patientId, patientId), eq(orders.type, "lab")))
    .orderBy(desc(orders.createdAt));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    labName: r.labName,
    tooth: r.tooth,
    dueAt: r.dueAt,
    sentOn: r.sentOn,
    receivedOn: r.receivedOn,
    createdAt: r.createdAt,
  }));
}

/** Sends something to the lab: what, which lab, which tooth, when it is due back. */
export async function createLabOrder(
  tx: Tx,
  a: Actor,
  input: {
    patientId: string;
    name: string;
    labName: string | null;
    tooth: number | null;
    dueOn: string | null;
  },
): Promise<LabResult> {
  if (!can(asMember(a), "chart.view_edit", { mode: "write" })) throw new ForbiddenError();
  const name = input.name.trim().slice(0, 120);
  if (
    !name ||
    (input.tooth !== null && !isValidTooth(input.tooth)) ||
    (input.dueOn !== null && !isDateKey(input.dueOn))
  )
    return { ok: false, error: "invalid" };
  const [patient] = await tx
    .select({ id: patients.id })
    .from(patients)
    .where(and(eq(patients.id, input.patientId), isNull(patients.deletedAt)));
  if (!patient) return { ok: false, error: "not_found" };
  const [row] = await tx
    .insert(orders)
    .values({
      clinicId: a.clinicId,
      patientId: input.patientId,
      type: "lab",
      name,
      labName: input.labName?.trim().slice(0, 80) || null,
      tooth: input.tooth,
      dueAt: input.dueOn ? new Date(`${input.dueOn}T09:00:00Z`) : null,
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

/** Stamps the day the work left for the lab, or came back. Sent first; each only once; received not before sent. */
export async function setLabDate(
  tx: Tx,
  a: Actor,
  orderId: string,
  which: "sent" | "received",
  dateKey: string,
): Promise<LabResult> {
  if (!can(asMember(a), "chart.view_edit", { mode: "write" })) throw new ForbiddenError();
  if (!isDateKey(dateKey)) return { ok: false, error: "invalid" };
  const [order] = await tx
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.type, "lab")));
  if (!order) return { ok: false, error: "not_found" };
  if (which === "sent") {
    if (order.sentOn) return { ok: false, error: "invalid_state" };
    await tx.update(orders).set({ sentOn: dateKey, status: "scheduled" }).where(eq(orders.id, orderId));
  } else {
    if (!order.sentOn || order.receivedOn || dateKey < order.sentOn)
      return { ok: false, error: "invalid_state" };
    await tx.update(orders).set({ receivedOn: dateKey, status: "reviewed" }).where(eq(orders.id, orderId));
  }
  await audit(tx, {
    ...base(a),
    action: `order.lab_${which}`,
    entity: "order",
    entityId: orderId,
    patientId: order.patientId,
  });
  return { ok: true, id: orderId };
}
