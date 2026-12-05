import { hashPassword } from "better-auth/crypto";
import { randomBytes } from "node:crypto";
import { and, count, eq, gt, isNull, ne, sql } from "drizzle-orm";
import { generateOneTimePassword, practitionerLimit } from "@/features/admin/rules";
import { createToken } from "@/features/auth/tokens";
import { audit } from "@/server/audit";
import type { StaffActor } from "@/server/action";
import type { Tx } from "@/server/db";
import { accounts, auditLog, clinicRoles, clinics, members, sessions, users } from "@/server/db/schema";
import { uuidv7 } from "@/server/db/uuid";
import { can } from "@/server/permissions/can";
import { ForbiddenError } from "@/server/permissions/errors";
import type { RoleKey } from "@/server/permissions/matrix";

/**
 * Team management (docs/MVP-COMPLETION-PLAN.md › M1.3). Whoever has `settings.manage` (owner, co-owner). The owner
 * role is never granted or taken away here (the platform does that), so a clinic can't lock itself out. Only the
 * owner gives or takes away the co-owner role, and a co-owner can't change, disable or reset another co-owner.
 */

export const ASSIGNABLE_ROLES = [
  "co_owner",
  "doctor",
  "receptionist",
  "accountant",
  "assistant",
] as const satisfies readonly RoleKey[];
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export type TeamError =
  | "email_unavailable"
  | "too_many"
  | "seat_limit"
  | "not_found"
  | "owner_protected"
  | "owner_only"
  | "self"
  | "not_managed";

/** The owner is protected from everyone here; a co-owner from everyone but the owner. */
function isProtected(actor: StaffActor, targetRole: RoleKey) {
  return targetRole === "owner" || (targetRole === "co_owner" && actor.role !== "owner");
}

function assertOwner(actor: StaffActor) {
  if (!can({ id: actor.memberId, role: actor.role }, "settings.manage", { mode: "write" }))
    throw new ForbiddenError();
}

async function seats(tx: Tx, clinicId: string) {
  const [clinic] = await tx
    .select({ plan: clinics.plan, extra: clinics.extraPractitioners })
    .from(clinics)
    .where(eq(clinics.id, clinicId));
  const [used] = await tx
    .select({ n: count() })
    .from(members)
    .where(
      and(eq(members.clinicId, clinicId), eq(members.status, "active"), eq(members.isPractitioner, true)),
    );
  return { limit: clinic ? practitionerLimit(clinic.plan, clinic.extra) : 0, used: Number(used?.n ?? 0) };
}

export async function listTeam(tx: Tx, actor: StaffActor) {
  assertOwner(actor);
  const rows = await tx
    .select({
      memberId: members.id,
      userId: users.id,
      name: users.name,
      email: users.email,
      role: members.role,
      customRoleId: members.customRoleId,
      isPractitioner: members.isPractitioner,
      status: members.status,
      managed: sql<boolean>`coalesce(${users.managedByClinicId} = ${members.clinicId}, false)`,
      twoFactorEnabled: users.twoFactorEnabled,
    })
    .from(members)
    .innerJoin(users, eq(users.id, members.userId))
    .where(eq(members.clinicId, actor.clinicId))
    .orderBy(members.createdAt);
  return { rows, seats: await seats(tx, actor.clinicId) };
}

export type AddResult =
  { ok: true; email: string; oneTimePassword: string } | { ok: false; error: TeamError };

/** Adds a person with a one-time password (shown once; they must change it at first sign-in). */
export async function addMember(
  tx: Tx,
  actor: StaffActor,
  input: { name: string; email: string; role: AssignableRole; isPractitioner: boolean },
): Promise<AddResult> {
  assertOwner(actor);
  if (input.role === "co_owner" && actor.role !== "owner") return { ok: false, error: "owner_only" };
  const email = input.email.trim().toLowerCase();
  const [existing] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));
  // An existing account may belong to another clinic; joining it to this one comes with email invites (M1.4).
  // The refusal is deliberately vague, and repeated refusals are limited, so owners can't probe which emails
  // have accounts elsewhere.
  if (existing) {
    const [recent] = await tx
      .select({ n: count() })
      .from(auditLog)
      .where(
        and(
          eq(auditLog.clinicId, actor.clinicId),
          eq(auditLog.action, "member.add_refused"),
          gt(auditLog.at, new Date(Date.now() - 3_600_000)),
        ),
      );
    if (Number(recent?.n ?? 0) >= 5) return { ok: false, error: "too_many" };
    await audit(tx, {
      clinicId: actor.clinicId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "member.add_refused",
      entity: "member",
    });
    return { ok: false, error: "email_unavailable" };
  }
  if (input.isPractitioner) {
    const s = await seats(tx, actor.clinicId);
    if (s.limit !== null && s.used >= s.limit) return { ok: false, error: "seat_limit" };
  }
  const password = generateOneTimePassword();
  const userId = uuidv7();
  await tx.insert(users).values({
    id: userId,
    email,
    name: input.name.trim(),
    emailVerified: true,
    mustChangePassword: true,
    managedByClinicId: actor.clinicId,
  });
  await tx.insert(accounts).values({
    id: uuidv7(),
    userId,
    accountId: userId,
    providerId: "credential",
    password: await hashPassword(password),
  });
  const [member] = await tx
    .insert(members)
    .values({
      clinicId: actor.clinicId,
      userId,
      role: input.role,
      isPractitioner: input.isPractitioner,
      status: "active",
    })
    .returning({ id: members.id });
  await audit(tx, {
    clinicId: actor.clinicId,
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: "member.add",
    entity: "member",
    entityId: member.id,
  });
  return { ok: true, email, oneTimePassword: password };
}

export type InviteResult =
  | { ok: true; email: string; name: string; token: string; clinicName: string }
  | { ok: false; error: TeamError };

/**
 * Adds a person and prepares an email invitation instead of a one-time password: the account is created with a random
 * password nobody sees, and a single-use link (72 hours) lets them choose their own. The caller sends the email after the
 * transaction commits. Same rules as `addMember`: owner only, seat limit, and an email that already has an account is
 * refused with the same vague answer.
 */
export async function inviteMember(
  tx: Tx,
  actor: StaffActor,
  input: { name: string; email: string; role: AssignableRole; isPractitioner: boolean },
): Promise<InviteResult> {
  const added = await addMember(tx, actor, input);
  if (!added.ok) return added;
  const [user] = await tx.select().from(users).where(eq(users.email, added.email));
  // addMember chose a one-time password that no one will ever be shown: replace it with a random one and let the link set the real one.
  await tx
    .update(accounts)
    .set({ password: await hashPassword(randomBytes(32).toString("base64url")) })
    .where(eq(accounts.userId, user.id));
  await tx.update(users).set({ mustChangePassword: false }).where(eq(users.id, user.id));
  const [clinic] = await tx
    .select({ nameAr: clinics.nameAr })
    .from(clinics)
    .where(eq(clinics.id, actor.clinicId));
  const token = await createToken(tx, { userId: user.id, kind: "invite", clinicId: actor.clinicId });
  return { ok: true, email: added.email, name: input.name.trim(), token, clinicName: clinic?.nameAr ?? "" };
}

async function target(tx: Tx, actor: StaffActor, memberId: string) {
  const [m] = await tx
    .select()
    .from(members)
    .where(and(eq(members.id, memberId), eq(members.clinicId, actor.clinicId)));
  return m ?? null;
}

type Change = { ok: true } | { ok: false; error: TeamError };

export async function changeRole(
  tx: Tx,
  actor: StaffActor,
  memberId: string,
  role: AssignableRole | `custom:${string}`,
): Promise<Change> {
  assertOwner(actor);
  const m = await target(tx, actor, memberId);
  if (!m) return { ok: false, error: "not_found" };
  if (m.role === "owner") return { ok: false, error: "owner_protected" };
  if ((m.role === "co_owner" || role === "co_owner") && actor.role !== "owner")
    return { ok: false, error: "owner_only" };
  if (role.startsWith("custom:")) {
    // A clinic-made role (phase 5): the member keeps its base role, and its grants come from the custom role.
    const [r] = await tx
      .select({ id: clinicRoles.id, baseRole: clinicRoles.baseRole })
      .from(clinicRoles)
      .where(
        and(
          eq(clinicRoles.id, role.slice("custom:".length)),
          eq(clinicRoles.clinicId, actor.clinicId),
          isNull(clinicRoles.archivedAt),
        ),
      );
    if (!r) return { ok: false, error: "not_found" };
    await tx.update(members).set({ role: r.baseRole, customRoleId: r.id }).where(eq(members.id, m.id));
  } else {
    await tx
      .update(members)
      .set({ role: role as AssignableRole, customRoleId: null })
      .where(eq(members.id, m.id));
  }
  await audit(tx, {
    clinicId: actor.clinicId,
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: "member.role",
    entity: "member",
    entityId: m.id,
    reason: `${m.role} → ${role}`,
  });
  return { ok: true };
}

/** Practitioner seats are limited by the plan; the refusal never removes anyone. */
export async function setPractitioner(
  tx: Tx,
  actor: StaffActor,
  memberId: string,
  value: boolean,
): Promise<Change> {
  assertOwner(actor);
  const m = await target(tx, actor, memberId);
  if (!m) return { ok: false, error: "not_found" };
  if (value && !m.isPractitioner && m.status === "active") {
    const s = await seats(tx, actor.clinicId);
    if (s.limit !== null && s.used >= s.limit) return { ok: false, error: "seat_limit" };
  }
  await tx.update(members).set({ isPractitioner: value }).where(eq(members.id, m.id));
  await audit(tx, {
    clinicId: actor.clinicId,
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: "member.practitioner",
    entity: "member",
    entityId: m.id,
    reason: String(value),
  });
  return { ok: true };
}

/** Disabling signs the person out everywhere; their history stays. Nobody can disable the owner or themselves. */
export async function setActive(
  tx: Tx,
  actor: StaffActor,
  memberId: string,
  active: boolean,
): Promise<Change> {
  assertOwner(actor);
  const m = await target(tx, actor, memberId);
  if (!m) return { ok: false, error: "not_found" };
  if (m.userId === actor.userId) return { ok: false, error: "self" };
  if (isProtected(actor, m.role)) return { ok: false, error: "owner_protected" };
  if (active && m.isPractitioner) {
    const s = await seats(tx, actor.clinicId);
    if (s.limit !== null && s.used >= s.limit) return { ok: false, error: "seat_limit" };
  }
  await tx
    .update(members)
    .set({ status: active ? "active" : "disabled" })
    .where(and(eq(members.id, m.id), ne(members.role, "owner")));
  if (!active) await tx.delete(sessions).where(eq(sessions.userId, m.userId));
  await audit(tx, {
    clinicId: actor.clinicId,
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: active ? "member.enable" : "member.disable",
    entity: "member",
    entityId: m.id,
  });
  return { ok: true };
}

export type PasswordResult =
  { ok: true; email: string; oneTimePassword: string } | { ok: false; error: TeamError };

/** A new one-time password, only for accounts this clinic created: others may belong to another clinic too. */
export async function resetPassword(tx: Tx, actor: StaffActor, memberId: string): Promise<PasswordResult> {
  assertOwner(actor);
  const m = await target(tx, actor, memberId);
  if (!m) return { ok: false, error: "not_found" };
  if (m.userId === actor.userId) return { ok: false, error: "self" };
  if (isProtected(actor, m.role)) return { ok: false, error: "owner_protected" };
  const [account] = await tx
    .select({ managedBy: users.managedByClinicId })
    .from(users)
    .where(eq(users.id, m.userId));
  if (account?.managedBy !== actor.clinicId) return { ok: false, error: "not_managed" };
  const password = generateOneTimePassword();
  await tx
    .update(accounts)
    .set({ password: await hashPassword(password) })
    .where(and(eq(accounts.userId, m.userId), eq(accounts.providerId, "credential")));
  await tx.update(users).set({ mustChangePassword: true }).where(eq(users.id, m.userId));
  await tx.delete(sessions).where(eq(sessions.userId, m.userId));
  const [u] = await tx.select({ email: users.email }).from(users).where(eq(users.id, m.userId));
  await audit(tx, {
    clinicId: actor.clinicId,
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: "member.password_reset",
    entity: "member",
    entityId: m.id,
  });
  return { ok: true, email: u?.email ?? "", oneTimePassword: password };
}
