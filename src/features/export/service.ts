import { and, desc, eq, gt, inArray } from "drizzle-orm";
import { audit } from "@/server/audit";
import type { Tx } from "@/server/db";
import { dataExports, type ExportStatus } from "@/server/db/schema";
import { can } from "@/server/permissions/can";
import { ForbiddenError } from "@/server/permissions/errors";
import type { RoleKey } from "@/server/permissions/matrix";

export type Actor = { clinicId: string; userId: string; memberId: string; role: RoleKey };

const asMember = (a: Actor) => ({ id: a.memberId, role: a.role });
const base = (a: Actor) => ({ clinicId: a.clinicId, actorUserId: a.userId, actorRole: a.role });

/** The clinic's whole record leaves the building: owner only. */
function assertOwner(a: Actor, mode: "read" | "write") {
  if (!can(asMember(a), "settings.manage", { mode })) throw new ForbiddenError();
}

const DAY = 86_400_000;
/** How long a finished export can be downloaded. */
export const EXPORT_TTL_DAYS = 7;
/** At most this many exports a day, so a stuck button can't fill storage. */
const PER_DAY = 3;

export type RequestResult = { ok: true; id: string } | { ok: false; error: "in_progress" | "too_many" };

/** Asks for an export. One at a time, a few per day; the caller then queues the build job. */
export async function requestExport(tx: Tx, a: Actor, now = new Date()): Promise<RequestResult> {
  assertOwner(a, "write");
  const [active] = await tx
    .select({ id: dataExports.id })
    .from(dataExports)
    .where(inArray(dataExports.status, ["queued", "running"]))
    .limit(1);
  if (active) return { ok: false, error: "in_progress" };
  const recent = await tx
    .select({ id: dataExports.id })
    .from(dataExports)
    .where(gt(dataExports.createdAt, new Date(now.getTime() - DAY)));
  if (recent.length >= PER_DAY) return { ok: false, error: "too_many" };
  const [row] = await tx
    .insert(dataExports)
    .values({ clinicId: a.clinicId, requestedBy: a.memberId })
    .returning({ id: dataExports.id });
  await audit(tx, { ...base(a), action: "data.export_request", entity: "data_export", entityId: row.id });
  return { ok: true, id: row.id };
}

export type ExportView = {
  id: string;
  status: ExportStatus;
  createdAt: Date;
  readyAt: Date | null;
  expiresAt: Date | null;
  expired: boolean;
  parts: { index: number; sizeBytes: number }[];
};

export async function listExports(tx: Tx, a: Actor, now = new Date()): Promise<ExportView[]> {
  assertOwner(a, "read");
  const rows = await tx.select().from(dataExports).orderBy(desc(dataExports.createdAt)).limit(10);
  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    createdAt: r.createdAt,
    readyAt: r.readyAt,
    expiresAt: r.expiresAt,
    expired: r.expiresAt !== null && r.expiresAt < now,
    parts: r.parts.map((p, i) => ({ index: i + 1, sizeBytes: p.sizeBytes })),
  }));
}

export type DownloadAuth =
  { ok: true; key: string; filename: string } | { ok: false; error: "not_found" | "expired" };

/** Permission, expiry and an audit row before a part is signed for download. */
export async function authorizeExportPart(
  tx: Tx,
  a: Actor,
  exportId: string,
  part: number,
  now = new Date(),
): Promise<DownloadAuth> {
  assertOwner(a, "read");
  const [row] = await tx
    .select()
    .from(dataExports)
    .where(and(eq(dataExports.id, exportId), eq(dataExports.status, "ready")));
  const key = row?.parts[part - 1]?.key;
  if (!row || !key) return { ok: false, error: "not_found" };
  if (row.expiresAt && row.expiresAt < now) return { ok: false, error: "expired" };
  await audit(tx, {
    ...base(a),
    action: "data.export_download",
    entity: "data_export",
    entityId: exportId,
    reason: `part ${part}`,
  });
  return {
    ok: true,
    key,
    filename: `tebbdesk-export-${row.createdAt.toISOString().slice(0, 10)}-part${part}.zip`,
  };
}
