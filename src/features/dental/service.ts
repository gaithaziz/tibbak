import { asc, eq } from "drizzle-orm";
import { audit } from "@/server/audit";
import type { Tx } from "@/server/db";
import { dentalChartEntries, patients, type ToothCondition, type ToothStatus } from "@/server/db/schema";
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
