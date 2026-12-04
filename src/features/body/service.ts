import { and, asc, eq, isNull } from "drizzle-orm";
import { audit } from "@/server/audit";
import type { Tx } from "@/server/db";
import { bodyFindings, patients, type FindingKind } from "@/server/db/schema";
import { can } from "@/server/permissions/can";
import { ForbiddenError } from "@/server/permissions/errors";
import type { RoleKey } from "@/server/permissions/matrix";
import { isRegion } from "./regions";
import type { FindingEntry } from "./state";

export type Actor = { clinicId: string; userId: string; memberId: string; role: RoleKey };
export const KINDS: FindingKind[] = ["pain", "injury", "swelling", "limitation", "other"];

const asMember = (a: Actor) => ({ id: a.memberId, role: a.role });

export async function addFinding(
  tx: Tx,
  a: Actor,
  input: {
    patientId: string;
    region: string;
    kind: FindingKind;
    status: "active" | "resolved";
    note?: string | null;
  },
): Promise<{ ok: true; id: string } | { ok: false; error: "not_found" | "invalid" }> {
  if (!can(asMember(a), "chart.view_edit", { mode: "write" })) throw new ForbiddenError();
  const note = input.note?.trim() || null;
  if (
    !isRegion(input.region) ||
    !KINDS.includes(input.kind) ||
    !["active", "resolved"].includes(input.status) ||
    (note && note.length > 200)
  )
    return { ok: false, error: "invalid" };
  const [p] = await tx.select({ id: patients.id }).from(patients).where(eq(patients.id, input.patientId));
  if (!p) return { ok: false, error: "not_found" };
  const [row] = await tx
    .insert(bodyFindings)
    .values({
      clinicId: a.clinicId,
      patientId: input.patientId,
      region: input.region,
      kind: input.kind,
      status: input.status,
      note,
      createdBy: a.memberId,
    })
    .returning({ id: bodyFindings.id });
  await audit(tx, {
    clinicId: a.clinicId,
    actorUserId: a.userId,
    actorRole: a.role,
    action: "chart.finding.add",
    entity: "body_finding",
    entityId: row.id,
    patientId: input.patientId,
  });
  return { ok: true, id: row.id };
}

export async function listFindings(tx: Tx, a: Actor, patientId: string): Promise<FindingEntry[]> {
  if (!can(asMember(a), "chart.view_edit", { mode: "read" })) throw new ForbiddenError();
  const rows = await tx
    .select()
    .from(bodyFindings)
    .where(and(eq(bodyFindings.patientId, patientId), isNull(bodyFindings.deletedAt)))
    .orderBy(asc(bodyFindings.createdAt));
  return rows.map((r) => ({
    id: r.id,
    region: r.region,
    kind: r.kind,
    status: r.status,
    note: r.note,
    createdAt: r.createdAt,
  }));
}
