import { eq } from "drizzle-orm";
import { audit } from "@/server/audit";
import type { Tx } from "@/server/db";
import { clinics } from "@/server/db/schema";
import { uuidv7 } from "@/server/db/uuid";
import { can } from "@/server/permissions/can";
import { ForbiddenError } from "@/server/permissions/errors";
import { clinicLogoKey, putObject } from "@/server/storage";
import type { Actor } from "./service";

/** The clinic logo: a small image (the browser shrinks it), owner only, stored privately and served by /api/logo. */

export const LOGO_MAX_BYTES = 400_000;
export const LOGO_MIMES = ["image/png", "image/jpeg", "image/webp"] as const;

/** Trust the file's own bytes, not the type the browser claims. */
export function sniffImage(bytes: Uint8Array): (typeof LOGO_MIMES)[number] | null {
  if (bytes.length > 12 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
    return "image/png";
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (
    bytes.length > 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  )
    return "image/webp";
  return null;
}

/** `staleKey` is the replaced object; delete it only after the transaction has committed. */
export type LogoResult =
  | { ok: true; logoKey: string | null; staleKey: string | null }
  | { ok: false; error: "too_large" | "bad_type" };

function assertOwner(actor: Actor) {
  if (!can({ id: actor.memberId, role: actor.role }, "settings.manage", { mode: "write" }))
    throw new ForbiddenError();
}

export async function saveLogo(tx: Tx, actor: Actor, bytes: Uint8Array): Promise<LogoResult> {
  assertOwner(actor);
  if (bytes.length > LOGO_MAX_BYTES) return { ok: false, error: "too_large" };
  const mime = sniffImage(bytes);
  if (!mime) return { ok: false, error: "bad_type" };
  const [before] = await tx
    .select({ key: clinics.logoKey })
    .from(clinics)
    .where(eq(clinics.id, actor.clinicId));
  const key = clinicLogoKey(actor.clinicId, uuidv7(), mime);
  await putObject(key, bytes, mime);
  await tx.update(clinics).set({ logoKey: key }).where(eq(clinics.id, actor.clinicId));
  await audit(tx, {
    clinicId: actor.clinicId,
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: "clinic.logo",
    entity: "clinic",
    entityId: actor.clinicId,
  });
  return { ok: true, logoKey: key, staleKey: before?.key ?? null };
}

export async function removeLogo(tx: Tx, actor: Actor): Promise<LogoResult> {
  assertOwner(actor);
  const [before] = await tx
    .select({ key: clinics.logoKey })
    .from(clinics)
    .where(eq(clinics.id, actor.clinicId));
  await tx.update(clinics).set({ logoKey: null }).where(eq(clinics.id, actor.clinicId));
  await audit(tx, {
    clinicId: actor.clinicId,
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: "clinic.logo_remove",
    entity: "clinic",
    entityId: actor.clinicId,
  });
  return { ok: true, logoKey: null, staleKey: before?.key ?? null };
}
