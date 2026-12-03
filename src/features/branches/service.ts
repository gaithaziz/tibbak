import { and, count, eq, gt, isNull, ne } from "drizzle-orm";
import { branchLimit, hasFeature } from "@/features/subscription/catalog";
import type { StaffActor } from "@/server/action";
import { audit } from "@/server/audit";
import { currentBranch, liveBranches } from "@/server/branch";
import type { Tx } from "@/server/db";
import { appointments, branches, clinics } from "@/server/db/schema";
import { can } from "@/server/permissions/can";
import { ForbiddenError } from "@/server/permissions/errors";

/**
 * Branches (docs/PLANS-PRO-ADMIN-PLAN.md phase 6). Every clinic has at least one. More than one needs a plan with
 * `multi_branch` (Pro, custom) and stays within `branchLimit` (plan + bought). Owner (`settings.manage`) only.
 * Branches are archived, never deleted (appointments and cash boxes point at them).
 */

export type BranchInput = {
  name: string;
  address: string | null;
  mapUrl: string | null;
  phone: string | null;
};
export type BranchError =
  "plan_required" | "limit_reached" | "not_found" | "last_branch" | "has_appointments";

function assertOwner(actor: StaffActor, mode: "read" | "write") {
  if (!can({ id: actor.memberId, role: actor.role }, "settings.manage", { mode })) throw new ForbiddenError();
}

async function clinicOf(tx: Tx, clinicId: string) {
  const [c] = await tx
    .select({ plan: clinics.plan, extraBranches: clinics.extraBranches })
    .from(clinics)
    .where(eq(clinics.id, clinicId));
  if (!c) throw new ForbiddenError();
  return c;
}

export async function listBranches(tx: Tx, actor: StaffActor) {
  assertOwner(actor, "read");
  const [rows, c, current] = [
    await liveBranches(tx),
    await clinicOf(tx, actor.clinicId),
    await currentBranch(tx),
  ];
  return {
    rows,
    currentId: current?.id ?? null,
    limit: branchLimit(c.plan, c.extraBranches),
    allowed: hasFeature(c.plan, "multi_branch"),
  };
}

export async function createBranch(
  tx: Tx,
  actor: StaffActor,
  input: BranchInput,
): Promise<{ ok: true; id: string } | { ok: false; error: BranchError }> {
  assertOwner(actor, "write");
  const c = await clinicOf(tx, actor.clinicId);
  if (!hasFeature(c.plan, "multi_branch")) return { ok: false, error: "plan_required" };
  const [{ n }] = await tx.select({ n: count() }).from(branches).where(isNull(branches.deletedAt));
  const limit = branchLimit(c.plan, c.extraBranches);
  if (limit !== null && Number(n) >= limit) return { ok: false, error: "limit_reached" };
  // A new branch starts with the hours of the branch in use; the owner adjusts them in Settings › Hours.
  const template = await currentBranch(tx);
  const [row] = await tx
    .insert(branches)
    .values({ clinicId: actor.clinicId, ...input, workingHours: template?.workingHours ?? {} })
    .returning({ id: branches.id });
  await audit(tx, {
    clinicId: actor.clinicId,
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: "branch.create",
    entity: "branch",
    entityId: row.id,
  });
  return { ok: true, id: row.id };
}

export async function updateBranch(
  tx: Tx,
  actor: StaffActor,
  id: string,
  input: BranchInput,
): Promise<{ ok: true } | { ok: false; error: BranchError }> {
  assertOwner(actor, "write");
  const done = await tx
    .update(branches)
    .set(input)
    .where(and(eq(branches.id, id), isNull(branches.deletedAt)))
    .returning({ id: branches.id });
  if (!done.length) return { ok: false, error: "not_found" };
  await audit(tx, {
    clinicId: actor.clinicId,
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: "branch.update",
    entity: "branch",
    entityId: id,
  });
  return { ok: true };
}

/** Archives a branch with no upcoming appointments; the last branch always stays. */
export async function archiveBranch(
  tx: Tx,
  actor: StaffActor,
  id: string,
  now = new Date(),
): Promise<{ ok: true } | { ok: false; error: BranchError }> {
  assertOwner(actor, "write");
  const [{ n }] = await tx.select({ n: count() }).from(branches).where(isNull(branches.deletedAt));
  if (Number(n) <= 1) return { ok: false, error: "last_branch" };
  const [{ upcoming }] = await tx
    .select({ upcoming: count() })
    .from(appointments)
    .where(
      and(
        eq(appointments.branchId, id),
        isNull(appointments.deletedAt),
        ne(appointments.status, "cancelled"),
        gt(appointments.startsAt, now),
      ),
    );
  if (Number(upcoming) > 0) return { ok: false, error: "has_appointments" };
  const done = await tx
    .update(branches)
    .set({ deletedAt: now })
    .where(and(eq(branches.id, id), isNull(branches.deletedAt)))
    .returning({ id: branches.id });
  if (!done.length) return { ok: false, error: "not_found" };
  await audit(tx, {
    clinicId: actor.clinicId,
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: "branch.archive",
    entity: "branch",
    entityId: id,
  });
  return { ok: true };
}

/** For the branch switcher: the live branches anyone signed in may choose between (names only). */
export async function branchChoices(tx: Tx) {
  const rows = await liveBranches(tx);
  return rows.map((b) => ({ id: b.id, name: b.name }));
}
