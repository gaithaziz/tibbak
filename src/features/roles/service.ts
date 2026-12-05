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
 * A clinic's roles (docs/DOMAIN.md › Custom roles). Managed by whoever has `settings.manage` (owner, co-owner).
 * - The default roles (doctor, reception, accountant, assistant) can be edited for this clinic only: each permission
 *   set to a level it allows (`ALLOWED_LEVELS`), or reset to the default. Stored as a `builtin` row of clinic_roles.
 * - Roles a clinic made for itself (phase 5) keep working and can still be edited or archived; new ones can't be
 *   made since 2026-12-05 (owner's decision: edit the default roles instead).
 * The owner and co-owner roles are never customised.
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
    .where(
      and(
        eq(clinicRoles.clinicId, actor.clinicId),
        eq(clinicRoles.builtin, false),
        isNull(clinicRoles.archivedAt),
      ),
    )
    .orderBy(asc(clinicRoles.createdAt));
  const used = await tx
    .select({ roleId: members.customRoleId, n: count() })
    .from(members)
    .where(and(eq(members.clinicId, actor.clinicId), eq(members.status, "active")))
    .groupBy(members.customRoleId);
  const byRole = new Map(used.map((u) => [u.roleId, Number(u.n)]));
  return rows.map((r) => ({ ...r, baseRole: r.baseRole as BaseRole, members: byRole.get(r.id) ?? 0 }));
}

/** A default role as this clinic uses it: its grants (the clinic's edit, or the default) and how many use it. */
export type DefaultRoleRow = {
  baseRole: BaseRole;
  grants: Partial<Record<PermissionKey, Grant>>;
  edited: boolean;
  members: number;
};

export async function listDefaultRoles(tx: Tx, actor: StaffActor): Promise<DefaultRoleRow[]> {
  assertManager(actor);
  const edits = await tx
    .select({ baseRole: clinicRoles.baseRole, grants: clinicRoles.grants })
    .from(clinicRoles)
    .where(
      and(
        eq(clinicRoles.clinicId, actor.clinicId),
        eq(clinicRoles.builtin, true),
        isNull(clinicRoles.archivedAt),
      ),
    );
  const used = await tx
    .select({ role: members.role, n: count() })
    .from(members)
    .where(
      and(eq(members.clinicId, actor.clinicId), eq(members.status, "active"), isNull(members.customRoleId)),
    )
    .groupBy(members.role);
  const byRole = new Map(used.map((u) => [u.role, Number(u.n)]));
  return BASE_ROLES.map((baseRole) => {
    const edit = edits.find((e) => e.baseRole === baseRole);
    return {
      baseRole,
      grants: edit?.grants ?? DEFAULT_MATRIX[baseRole],
      edited: Boolean(edit),
      members: byRole.get(baseRole) ?? 0,
    };
  });
}

const auditGrants = (grants: Partial<Record<PermissionKey, Grant>>) =>
  Object.entries(grants)
    .map(([k, g]) => `${k}:${g.level}${g.level === "limit" ? g.maxPct : ""}`)
    .join(",")
    .slice(0, 400);

/** Saves this clinic's edit of a default role; every member on that role (without a clinic role) follows it. */
export async function saveDefaultRole(
  tx: Tx,
  actor: StaffActor,
  baseRole: BaseRole,
  rawGrants: unknown,
): Promise<{ ok: true } | { ok: false; error: RoleError }> {
  assertManager(actor);
  const grants = validGrants(rawGrants);
  if (!grants) return { ok: false, error: "invalid_grant" };
  const live = and(
    eq(clinicRoles.clinicId, actor.clinicId),
    eq(clinicRoles.builtin, true),
    eq(clinicRoles.baseRole, baseRole),
    isNull(clinicRoles.archivedAt),
  );
  const updated = await tx.update(clinicRoles).set({ grants }).where(live).returning({ id: clinicRoles.id });
  if (!updated.length)
    await tx.insert(clinicRoles).values({
      clinicId: actor.clinicId,
      nameAr: baseRole,
      baseRole,
      grants,
      builtin: true,
      createdBy: actor.userId,
    });
  await audit(tx, {
    clinicId: actor.clinicId,
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: "role.default_update",
    entity: "role",
    reason: `${baseRole}: ${auditGrants(grants)}`.slice(0, 400),
  });
  return { ok: true };
}

/** Puts a default role back to TebbDesk's defaults for this clinic (the edit is archived, not deleted). */
export async function resetDefaultRole(tx: Tx, actor: StaffActor, baseRole: BaseRole): Promise<{ ok: true }> {
  assertManager(actor);
  const done = await tx
    .update(clinicRoles)
    .set({ archivedAt: new Date() })
    .where(
      and(
        eq(clinicRoles.clinicId, actor.clinicId),
        eq(clinicRoles.builtin, true),
        eq(clinicRoles.baseRole, baseRole),
        isNull(clinicRoles.archivedAt),
      ),
    )
    .returning({ id: clinicRoles.id });
  if (done.length)
    await audit(tx, {
      clinicId: actor.clinicId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "role.default_reset",
      entity: "role",
      reason: baseRole,
    });
  return { ok: true };
}

/** A clinic-made role. No longer offered in the app (2026-12-05); kept for the roles clinics already made and tests. */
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
      and(
        eq(clinicRoles.id, id),
        eq(clinicRoles.clinicId, actor.clinicId),
        eq(clinicRoles.builtin, false),
        isNull(clinicRoles.archivedAt),
      ),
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
    reason: auditGrants(grants),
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
      and(
        eq(clinicRoles.id, id),
        eq(clinicRoles.clinicId, actor.clinicId),
        eq(clinicRoles.builtin, false),
        isNull(clinicRoles.archivedAt),
      ),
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
