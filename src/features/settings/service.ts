import { and, asc, desc, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import { audit } from "@/server/audit";
import type { Tx } from "@/server/db";
import { branches, services } from "@/server/db/schema";
import { can } from "@/server/permissions/can";
import type { RoleKey } from "@/server/permissions/matrix";
import { compactHours, normalizeHours, type WorkingHours } from "./hours";
import type { serviceSchema } from "./schemas";

export type Actor = { clinicId: string; userId: string; memberId: string; role: RoleKey };

export class ForbiddenError extends Error {
  constructor() {
    super("forbidden");
  }
}

/** Services and hours are owner-only (`settings.manage`). Checked here so no caller can skip it. */
function assertOwner(actor: Actor, mode: "read" | "write") {
  if (!can({ id: actor.memberId, role: actor.role }, "settings.manage", { mode })) throw new ForbiddenError();
}

const base = (a: Actor) => ({ clinicId: a.clinicId, actorUserId: a.userId, actorRole: a.role });

export async function listServices(tx: Tx, actor: Actor) {
  assertOwner(actor, "read");
  return tx.select().from(services).orderBy(desc(services.active), asc(services.nameAr));
}

type ServiceInput = z.output<typeof serviceSchema>;

export async function createService(tx: Tx, actor: Actor, input: ServiceInput) {
  assertOwner(actor, "write");
  const [row] = await tx
    .insert(services)
    .values({
      clinicId: actor.clinicId,
      nameAr: input.nameAr,
      nameEn: input.nameEn,
      durationMin: input.durationMin,
      priceFils: input.price,
      isBookableOnline: input.isBookableOnline,
      createdBy: actor.memberId,
    })
    .returning({ id: services.id });
  await audit(tx, { ...base(actor), action: "settings.service.create", entity: "service", entityId: row.id });
  return row.id;
}

export async function updateService(tx: Tx, actor: Actor, id: string, input: ServiceInput): Promise<boolean> {
  assertOwner(actor, "write");
  const done = await tx
    .update(services)
    .set({
      nameAr: input.nameAr,
      nameEn: input.nameEn,
      durationMin: input.durationMin,
      priceFils: input.price,
      isBookableOnline: input.isBookableOnline,
    })
    .where(eq(services.id, id))
    .returning({ id: services.id });
  if (done.length === 0) return false;
  await audit(tx, { ...base(actor), action: "settings.service.update", entity: "service", entityId: id });
  return true;
}

export async function setServiceActive(tx: Tx, actor: Actor, id: string, active: boolean): Promise<boolean> {
  assertOwner(actor, "write");
  const done = await tx
    .update(services)
    .set({ active })
    .where(eq(services.id, id))
    .returning({ id: services.id });
  if (done.length === 0) return false;
  await audit(tx, {
    ...base(actor),
    action: active ? "settings.service.activate" : "settings.service.deactivate",
    entity: "service",
    entityId: id,
  });
  return true;
}

/** Basic plan has one branch; with several, the oldest is edited until branch settings exist. */
async function mainBranch(tx: Tx) {
  const [branch] = await tx
    .select()
    .from(branches)
    .where(isNull(branches.deletedAt))
    .orderBy(asc(branches.createdAt))
    .limit(1);
  return branch ?? null;
}

export async function getBranchHours(
  tx: Tx,
  actor: Actor,
): Promise<{ branchId: string; name: string; hours: WorkingHours } | null> {
  assertOwner(actor, "read");
  const branch = await mainBranch(tx);
  return branch
    ? { branchId: branch.id, name: branch.name, hours: normalizeHours(branch.workingHours) }
    : null;
}

export async function saveBranchHours(tx: Tx, actor: Actor, hours: WorkingHours): Promise<boolean> {
  assertOwner(actor, "write");
  const branch = await mainBranch(tx);
  if (!branch) return false;
  await tx
    .update(branches)
    .set({ workingHours: compactHours(hours) })
    .where(and(eq(branches.id, branch.id), isNull(branches.deletedAt)));
  await audit(tx, { ...base(actor), action: "settings.hours.update", entity: "branch", entityId: branch.id });
  return true;
}
