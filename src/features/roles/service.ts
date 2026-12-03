import { and, asc, count, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { StaffActor } from "@/server/action";
import { audit } from "@/server/audit";
import type { Tx } from "@/server/db";
import { clinicRoles, members } from "@/server/db/schema";
import { can } from "@/server/permissions/can";
import { ForbiddenError } from "@/server/permissions/errors";
import {
  ALLOWED_LEVELS,
  DEFAULT_MATRIX,
  PERMISSION_KEYS,
  type Grant,
  type PermissionKey,
} from "@/server/permissions/matrix";

/**
 * Clinic-made roles (docs/PLANS-PRO-ADMIN-PLAN.md phase 5, every plan). Managed by whoever manages the team
 * (`settings.manage`, the owner by default). A role starts from a default role's grants and can change each
 * permission to a level that permission allows (`ALLOWED_LEVELS`). The owner role is never customised.
 */

export const BASE_ROLES = ["doctor", "receptionist", "accountant", "assistant"] as const;
export type BaseRole = (typeof BASE_ROLES)[number];

export type RoleRow = {
  id: string;
  nameAr: string;
  nameEn: string | null;
  baseRole: BaseRole;
  grants: Partial<Record<PermissionKey, Grant>>;
  members: number;
};

export type RoleError = "not_found" | "in_use" | "invalid_grant";

function assertManager(actor: StaffActor) {
  if (!can({ id: actor.memberId, role: actor.role }, "settings.manage", { mode: "write" }))
    throw new ForbiddenError();
}

const grantSchema = z.discriminatedUnion("level", [
  z.object({ level: z.literal("full") }),
  z.object({ level: z.literal("own") }),
  z.object({ level: z.literal("read") }),
  z.object({ level: z.literal("upload_only") }),
  z.object({ level: z.literal("limit"), maxPct: z.number().int().min(0).max(100) }),
]);

/** Each key a known permission, each level one that permission allows; missing keys mean "no access". */
export function validGrants(raw: unknown): Partial<Record<PermissionKey, Grant>> | null {
  if (!raw || typeof raw !== "object") return null;
  const out: Partial<Record<PermissionKey, Grant>> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!(PERMISSION_KEYS as readonly string[]).includes(key)) return null;
    const g = grantSchema.safeParse(value);
    if (!g.success) return null;
    if (!ALLOWED_LEVELS[key as PermissionKey].includes(g.data.level)) return null;
    out[key as PermissionKey] = g.data;
  }
  return out;
}

export async function listRoles(tx: Tx, actor: StaffActor): Promise<RoleRow[]> {
  assertManager(actor);
  const rows = await tx
    .select({
      id: clinicRoles.id,
      nameAr: clinicRoles.nameAr,
      nameEn: clinicRoles.nameEn,
      baseRole: clinicRoles.baseRole,
      grants: clinicRoles.grants,
    })
    .from(clinicRoles)
    .where(and(eq(clinicRoles.clinicId, actor.clinicId), isNull(clinicRoles.archivedAt)))
    .orderBy(asc(clinicRoles.createdAt));
  const used = await tx
    .select({ roleId: members.customRoleId, n: count() })
    .from(members)
    .where(and(eq(members.clinicId, actor.clinicId), eq(members.status, "active")))
    .groupBy(members.customRoleId);
  const byRole = new Map(used.map((u) => [u.roleId, Number(u.n)]));
  return rows.map((r) => ({ ...r, baseRole: r.baseRole as BaseRole, members: byRole.get(r.id) ?? 0 }));
}

export async function createRole(
  tx: Tx,
  actor: StaffActor,
  input: { nameAr: string; nameEn: string | null; baseRole: BaseRole },
): Promise<{ ok: true; id: string }> {
  assertManager(actor);
  const [row] = await tx
    .insert(clinicRoles)
    .values({
      clinicId: actor.clinicId,
      nameAr: input.nameAr,
      nameEn: input.nameEn,
      baseRole: input.baseRole,
      grants: DEFAULT_MATRIX[input.baseRole],
      createdBy: actor.userId,
    })
    .returning({ id: clinicRoles.id });
  await audit(tx, {
    clinicId: actor.clinicId,
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: "role.create",
    entity: "role",
    entityId: row.id,
    reason: `from ${input.baseRole}`,
  });
  return { ok: true, id: row.id };
}

export async function updateRole(
  tx: Tx,
  actor: StaffActor,
  id: string,
  input: { nameAr: string; nameEn: string | null; grants: unknown },
): Promise<{ ok: true } | { ok: false; error: RoleError }> {
  assertManager(actor);
  const grants = validGrants(input.grants);
  if (!grants) return { ok: false, error: "invalid_grant" };
  const done = await tx
    .update(clinicRoles)
    .set({ nameAr: input.nameAr, nameEn: input.nameEn, grants })
    .where(
      and(eq(clinicRoles.id, id), eq(clinicRoles.clinicId, actor.clinicId), isNull(clinicRoles.archivedAt)),
    )
    .returning({ id: clinicRoles.id });
  if (!done.length) return { ok: false, error: "not_found" };
  await audit(tx, {
    clinicId: actor.clinicId,
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: "role.update",
    entity: "role",
    entityId: id,
    reason: Object.entries(grants)
      .map(([k, g]) => `${k}:${g.level}${g.level === "limit" ? g.maxPct : ""}`)
      .join(",")
      .slice(0, 400),
  });
  return { ok: true };
}

/** Archives a role nobody active uses (archived roles keep their history; they can't be assigned). */
export async function archiveRole(
  tx: Tx,
  actor: StaffActor,
  id: string,
): Promise<{ ok: true } | { ok: false; error: RoleError }> {
  assertManager(actor);
  const [inUse] = await tx
    .select({ n: count() })
    .from(members)
    .where(and(eq(members.customRoleId, id), eq(members.status, "active")));
  if (Number(inUse?.n ?? 0) > 0) return { ok: false, error: "in_use" };
  const done = await tx
    .update(clinicRoles)
    .set({ archivedAt: new Date() })
    .where(
      and(eq(clinicRoles.id, id), eq(clinicRoles.clinicId, actor.clinicId), isNull(clinicRoles.archivedAt)),
    )
    .returning({ id: clinicRoles.id });
  if (!done.length) return { ok: false, error: "not_found" };
  await audit(tx, {
    clinicId: actor.clinicId,
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: "role.archive",
    entity: "role",
    entityId: id,
  });
  return { ok: true };
}
