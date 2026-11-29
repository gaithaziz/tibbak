import { eq } from "drizzle-orm";
import { audit } from "@/server/audit";
import type { Tx } from "@/server/db";
import { clinics, exercises, services } from "@/server/db/schema";
import { can } from "@/server/permissions/can";
import { ForbiddenError } from "@/server/permissions/errors";
import type { RoleKey } from "@/server/permissions/matrix";
import { PACK_KEYS, getPack } from "./index";

type Actor = { clinicId: string; userId: string; memberId: string; role: RoleKey };

/**
 * Chooses the clinic's pack and adds the pack's suggested services that the clinic doesn't have yet (matched by
 * name). It only ever adds: services the clinic edited or switched off, and everything in other packs, stay.
 */
export async function applyPack(
  tx: Tx,
  actor: Actor,
  key: string,
): Promise<{ ok: true; added: number } | { ok: false; error: "unknown_pack" }> {
  if (!can({ id: actor.memberId, role: actor.role }, "settings.manage", { mode: "write" }))
    throw new ForbiddenError();
  if (!(PACK_KEYS as string[]).includes(key)) return { ok: false, error: "unknown_pack" };
  const pack = getPack(key);
  await tx.update(clinics).set({ specialtyPack: key }).where(eq(clinics.id, actor.clinicId));
  const existing = await tx
    .select({ nameAr: services.nameAr })
    .from(services)
    .where(eq(services.clinicId, actor.clinicId));
  const have = new Set(existing.map((s) => s.nameAr));
  const missing = pack.services.filter((s) => !have.has(s.nameAr));
  if (missing.length) {
    await tx.insert(services).values(
      missing.map((s) => ({
        clinicId: actor.clinicId,
        nameAr: s.nameAr,
        nameEn: s.nameEn,
        durationMin: s.durationMin,
        priceFils: s.priceJd * 1000,
        packKey: key,
        createdBy: actor.memberId,
      })),
    );
  }
  const seedEx = pack.exercises ?? [];
  if (seedEx.length) {
    const haveEx = new Set(
      (
        await tx.select({ n: exercises.nameAr }).from(exercises).where(eq(exercises.clinicId, actor.clinicId))
      ).map((e) => e.n),
    );
    const missingEx = seedEx.filter((e) => !haveEx.has(e.nameAr));
    if (missingEx.length) {
      await tx.insert(exercises).values(
        missingEx.map((e) => ({
          clinicId: actor.clinicId,
          nameAr: e.nameAr,
          nameEn: e.nameEn,
          instructions: e.instructions,
          packKey: key,
          createdBy: actor.memberId,
        })),
      );
    }
  }
  await audit(tx, {
    clinicId: actor.clinicId,
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: "clinic.pack",
    entity: "clinic",
    entityId: actor.clinicId,
    reason: `${key}: +${missing.length} services`,
  });
  return { ok: true, added: missing.length };
}
