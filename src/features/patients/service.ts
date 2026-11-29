import { and, desc, eq, gte, ilike, isNull, or, sql } from "drizzle-orm";
import { phoneQueryKey, phoneSearchKey, toAsciiDigits } from "@/lib/format";
import { audit } from "@/server/audit";
import type { Tx } from "@/server/db";
import { auditLog, patients } from "@/server/db/schema";
import { can } from "@/server/permissions/can";
import type { RoleKey } from "@/server/permissions/matrix";
import type { ValidPatient } from "./schemas";

export const PAGE_SIZE = 30;

/** Who is acting. Built from the staff context; the service re-checks permissions itself. */
export type Actor = {
  clinicId: string;
  userId: string;
  memberId: string;
  role: RoleKey;
  discountLimitPct?: number | null;
};

import { ForbiddenError } from "@/server/permissions/errors";

export { ForbiddenError };

function assertCan(actor: Actor, mode: "read" | "write") {
  if (!can({ id: actor.memberId, role: actor.role }, "patients.manage", { mode })) throw new ForbiddenError();
}

const auditBase = (actor: Actor) => ({
  clinicId: actor.clinicId,
  actorUserId: actor.userId,
  actorRole: actor.role,
});

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** SQL condition for a search box: a name, or a phone by its last 9 digits. */
export function patientSearchCondition(q: string) {
  const digits = toAsciiDigits(q).replace(/\D/g, "");
  const byName = or(
    ilike(patients.nameAr, `%${escapeLike(q)}%`),
    ilike(patients.nameEn, `%${escapeLike(q)}%`),
  );
  // Only treat the query as a phone when it's mostly digits (so "Omar 2" still searches names).
  const isPhone = digits.length >= 3 && digits.length >= q.replace(/[\s+()-]/g, "").length;
  return isPhone ? sql`${patients.phoneKey} like ${`%${escapeLike(phoneQueryKey(q))}%`}` : byName!;
}

/** Newest first, 30 per page. `q` matches a name, or a phone by its last 9 digits. */
export async function listPatients(tx: Tx, actor: Actor, opts: { q?: string; page?: number }) {
  assertCan(actor, "read");
  const page = Math.max(1, Math.floor(opts.page ?? 1));
  const q = (opts.q ?? "").trim();
  const conditions = [isNull(patients.deletedAt)];
  if (q) conditions.push(patientSearchCondition(q));
  const rows = await tx
    .select()
    .from(patients)
    .where(and(...conditions))
    .orderBy(desc(patients.createdAt), desc(patients.id))
    .limit(PAGE_SIZE + 1)
    .offset((page - 1) * PAGE_SIZE);
  return { rows: rows.slice(0, PAGE_SIZE), hasNext: rows.length > PAGE_SIZE, page };
}

/** Another live patient with this phone (any file), if one exists. */
export async function findByPhone(tx: Tx, phone: string, exceptId?: string) {
  const rows = await tx
    .select({ id: patients.id, nameAr: patients.nameAr, fileNo: patients.fileNo })
    .from(patients)
    .where(and(eq(patients.phone, phone), isNull(patients.deletedAt)));
  return rows.find((r) => r.id !== exceptId) ?? null;
}

export type CreateResult =
  | { ok: true; id: string }
  | { ok: false; error: "duplicate"; existing: { id: string; nameAr: string; fileNo: number } };

export async function createPatient(tx: Tx, actor: Actor, input: ValidPatient): Promise<CreateResult> {
  assertCan(actor, "write");
  const existing = await findByPhone(tx, input.phone);
  if (existing) return { ok: false, error: "duplicate", existing };

  // Serialise file numbers per clinic: max + 1 inside the transaction, guarded by a lock.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${actor.clinicId}))`);
  const [{ next }] = await tx
    .select({ next: sql<number>`coalesce(max(${patients.fileNo}), 0) + 1` })
    .from(patients);

  const [row] = await tx
    .insert(patients)
    .values({
      clinicId: actor.clinicId,
      fileNo: Number(next),
      nameAr: input.nameAr,
      nameEn: input.nameEn,
      phone: input.phone,
      phoneKey: phoneSearchKey(input.phone),
      nationalId: input.nationalId,
      dob: input.dob,
      sex: input.sex,
      alerts: { allergies: input.allergies, conditions: input.conditions, medications: input.medications },
      whatsappOptIn: input.whatsappOptIn,
      dataConsentAt: new Date(),
      source: "staff",
      createdBy: actor.memberId,
    })
    .returning({ id: patients.id });
  await audit(tx, {
    ...auditBase(actor),
    action: "patient.create",
    entity: "patient",
    entityId: row.id,
    patientId: row.id,
  });
  return { ok: true, id: row.id };
}

export type UpdateResult =
  | { ok: true }
  | { ok: false; error: "not_found" }
  | { ok: false; error: "duplicate"; existing: { id: string; nameAr: string; fileNo: number } };

export async function updatePatient(
  tx: Tx,
  actor: Actor,
  id: string,
  input: Omit<ValidPatient, "dataConsent">,
): Promise<UpdateResult> {
  assertCan(actor, "write");
  const existing = await findByPhone(tx, input.phone, id);
  if (existing) return { ok: false, error: "duplicate", existing };
  const updated = await tx
    .update(patients)
    .set({
      nameAr: input.nameAr,
      nameEn: input.nameEn,
      phone: input.phone,
      phoneKey: phoneSearchKey(input.phone),
      nationalId: input.nationalId,
      dob: input.dob,
      sex: input.sex,
      alerts: { allergies: input.allergies, conditions: input.conditions, medications: input.medications },
      whatsappOptIn: input.whatsappOptIn,
    })
    .where(and(eq(patients.id, id), isNull(patients.deletedAt)))
    .returning({ id: patients.id });
  if (updated.length === 0) return { ok: false, error: "not_found" };
  await audit(tx, {
    ...auditBase(actor),
    action: "patient.update",
    entity: "patient",
    entityId: id,
    patientId: id,
  });
  return { ok: true };
}

/** Opening the panel is a view of the patient's record, so it is audited (DOMAIN › Audit events). */
export const VIEW_AUDIT_WINDOW_MS = 10 * 60 * 1000;

export async function openPatient(tx: Tx, actor: Actor, id: string, now = new Date()) {
  assertCan(actor, "read");
  const [patient] = await tx
    .select()
    .from(patients)
    .where(and(eq(patients.id, id), isNull(patients.deletedAt)))
    .limit(1);
  if (!patient) return null;
  // One audit row per person and patient per 10 minutes: a refresh after an edit is the same viewing.
  const since = new Date(now.getTime() - VIEW_AUDIT_WINDOW_MS);
  const [recent] = await tx
    .select({ id: auditLog.id })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.action, "patient.view"),
        eq(auditLog.patientId, id),
        eq(auditLog.actorUserId, actor.userId),
        gte(auditLog.at, since),
      ),
    )
    .limit(1);
  if (recent) return patient;
  await audit(tx, {
    ...auditBase(actor),
    action: "patient.view",
    entity: "patient",
    entityId: id,
    patientId: id,
  });
  return patient;
}

/** Soft delete, owner only. There is no patient-delete permission key, so settings.manage (owner-only) stands in. */
export async function softDeletePatient(tx: Tx, actor: Actor, id: string): Promise<boolean> {
  if (!can({ id: actor.memberId, role: actor.role }, "settings.manage", { mode: "write" }))
    throw new ForbiddenError();
  const done = await tx
    .update(patients)
    .set({ deletedAt: new Date() })
    .where(and(eq(patients.id, id), isNull(patients.deletedAt)))
    .returning({ id: patients.id });
  if (done.length === 0) return false;
  await audit(tx, {
    ...auditBase(actor),
    action: "patient.delete",
    entity: "patient",
    entityId: id,
    patientId: id,
  });
  return true;
}
