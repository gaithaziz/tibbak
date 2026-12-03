import { and, asc, eq, gte, inArray, isNull, lt } from "drizzle-orm";
import { audit } from "@/server/audit";
import type { Db, Tx } from "@/server/db";
import { runAsTenant } from "@/server/db";
import { appointments, clinics, members, messages, patients, services, users } from "@/server/db/schema";
import { dayBounds } from "@/lib/tz";
import { can, grantOf } from "@/server/permissions/can";
import type { RoleKey } from "@/server/permissions/matrix";
import { hasFeature } from "@/features/subscription/catalog";
import { validateReminderText, type ReminderTextError } from "./custom-text";
import { REMINDER_TEMPLATE_KEY } from "./template";

export type Actor = { clinicId: string; userId: string; memberId: string; role: RoleKey };

import { ForbiddenError } from "@/server/permissions/errors";

export { ForbiddenError };

const asMember = (a: Actor) => ({ id: a.memberId, role: a.role });

/**
 * Creates a `pending_manual` reminder for every active appointment on `dateKey` whose patient agreed to
 * WhatsApp messages. Idempotent (one per appointment and template), so the daily job and a page
 * load can both call it. Needs no actor: it is system work, scoped to the transaction's clinic.
 */
export async function ensureReminders(tx: Tx, clinicId: string, dateKey: string): Promise<number> {
  const { start, end } = dayBounds(dateKey);
  const due = await tx
    .select({ appointmentId: appointments.id, patientId: appointments.patientId })
    .from(appointments)
    .innerJoin(patients, eq(patients.id, appointments.patientId))
    .where(
      and(
        isNull(appointments.deletedAt),
        isNull(patients.deletedAt),
        inArray(appointments.status, ["booked", "confirmed"]),
        eq(appointments.reminderOptIn, true),
        eq(patients.whatsappOptIn, true),
        gte(appointments.startsAt, start),
        lt(appointments.startsAt, end),
      ),
    );
  if (due.length === 0) return 0;
  const inserted = await tx
    .insert(messages)
    .values(
      due.map((d) => ({
        clinicId,
        appointmentId: d.appointmentId,
        patientId: d.patientId,
        templateKey: REMINDER_TEMPLATE_KEY,
        channel: "manual" as const,
        status: "pending_manual" as const,
      })),
    )
    .onConflictDoNothing({ target: [messages.appointmentId, messages.templateKey] })
    .returning({ id: messages.id });
  return inserted.length;
}

/** The daily job body: every clinic that may still send reminders gets tomorrow's list built. */
export async function buildRemindersForAllClinics(database: Db, dateKey: string): Promise<number> {
  const open = await database
    .select({ id: clinics.id })
    .from(clinics)
    .where(inArray(clinics.status, ["trial", "active", "past_due"])); // read_only and later pause reminders
  let created = 0;
  for (const c of open) {
    created += await runAsTenant(database, c.id, (tx) => ensureReminders(tx, c.id, dateKey));
  }
  return created;
}

export type ReminderRow = {
  id: string;
  status: (typeof messages.$inferSelect)["status"];
  appointmentStatus: (typeof appointments.$inferSelect)["status"];
  startsAt: Date;
  patient: { id: string; nameAr: string; nameEn: string | null; phone: string };
  doctorName: string;
  serviceName: string;
};

/**
 * Reminders for one day, soonest first. Needs `appointments.view_book` for write; doctors (own scope)
 * only see their own appointments' reminders.
 */
export async function listReminders(tx: Tx, a: Actor, dateKey: string): Promise<ReminderRow[]> {
  const grant = grantOf(asMember(a), "appointments.view_book");
  if (
    !grant ||
    !can(asMember(a), "appointments.view_book", { mode: "write", ownedByMember: grant.level === "own" })
  ) {
    throw new ForbiddenError();
  }
  const { start, end } = dayBounds(dateKey);
  const rows = await tx
    .select({
      id: messages.id,
      status: messages.status,
      appointmentStatus: appointments.status,
      startsAt: appointments.startsAt,
      practitionerId: appointments.practitionerId,
      patientId: patients.id,
      nameAr: patients.nameAr,
      nameEn: patients.nameEn,
      phone: patients.phone,
      doctorName: users.name,
      serviceName: services.nameAr,
    })
    .from(messages)
    .innerJoin(appointments, eq(appointments.id, messages.appointmentId))
    .innerJoin(patients, eq(patients.id, messages.patientId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .innerJoin(members, eq(members.id, appointments.practitionerId))
    .innerJoin(users, eq(users.id, members.userId))
    .where(
      and(
        eq(messages.templateKey, REMINDER_TEMPLATE_KEY),
        isNull(appointments.deletedAt),
        inArray(appointments.status, ["booked", "confirmed"]),
        gte(appointments.startsAt, start),
        lt(appointments.startsAt, end),
        grant.level === "own" ? eq(appointments.practitionerId, a.memberId) : undefined,
      ),
    )
    .orderBy(asc(appointments.startsAt));
  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    appointmentStatus: r.appointmentStatus,
    startsAt: r.startsAt,
    patient: { id: r.patientId, nameAr: r.nameAr, nameEn: r.nameEn, phone: r.phone },
    doctorName: r.doctorName,
    serviceName: r.serviceName,
  }));
}

export type MarkResult = { ok: true } | { ok: false; error: "not_found" };

/** Staff opened the wa.me link: record it as sent (manual). Idempotent. */
export async function markSentManual(
  tx: Tx,
  a: Actor,
  messageId: string,
  now = new Date(),
): Promise<MarkResult> {
  const [row] = await tx
    .select({
      status: messages.status,
      patientId: messages.patientId,
      practitionerId: appointments.practitionerId,
    })
    .from(messages)
    .innerJoin(appointments, eq(appointments.id, messages.appointmentId))
    .where(eq(messages.id, messageId));
  if (!row) return { ok: false, error: "not_found" };
  if (
    !can(asMember(a), "appointments.view_book", {
      mode: "write",
      ownedByMember: row.practitionerId === a.memberId,
    })
  ) {
    throw new ForbiddenError();
  }
  if (row.status === "sent_manual") return { ok: true };
  await tx
    .update(messages)
    .set({ status: "sent_manual", sentAt: now, sentBy: a.memberId })
    .where(and(eq(messages.id, messageId), eq(messages.status, "pending_manual")));
  await audit(tx, {
    clinicId: a.clinicId,
    actorUserId: a.userId,
    actorRole: a.role,
    action: "reminder.sent_manual",
    entity: "message",
    entityId: messageId,
    patientId: row.patientId,
  });
  return { ok: true };
}

/**
 * Saves (or clears, with an empty text) the clinic's own reminder text. Owner only (`settings.manage`) and only on a
 * plan that includes it; the text is validated again here. Audited.
 */
export async function saveReminderText(
  tx: Tx,
  actor: { clinicId: string; userId: string; memberId: string; role: RoleKey },
  text: string,
): Promise<{ ok: true } | { ok: false; error: ReminderTextError | "plan_required" }> {
  if (!can({ id: actor.memberId, role: actor.role }, "settings.manage", { mode: "write" }))
    throw new ForbiddenError();
  const [clinic] = await tx
    .select({ plan: clinics.plan, settings: clinics.settings })
    .from(clinics)
    .where(eq(clinics.id, actor.clinicId));
  if (!clinic) throw new ForbiddenError();
  if (!hasFeature(clinic.plan, "custom_whatsapp_text")) return { ok: false, error: "plan_required" };
  const trimmed = text.trim();
  if (trimmed) {
    const check = validateReminderText(trimmed);
    if (!check.ok) return check;
  }
  const { reminderText: _old, ...rest } = (clinic.settings ?? {}) as Record<string, unknown>;
  void _old;
  await tx
    .update(clinics)
    .set({ settings: trimmed ? { ...rest, reminderText: trimmed } : rest })
    .where(eq(clinics.id, actor.clinicId));
  await audit(tx, {
    clinicId: actor.clinicId,
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: trimmed ? "settings.reminder_text.update" : "settings.reminder_text.reset",
    entity: "clinic",
    entityId: actor.clinicId,
  });
  return { ok: true };
}
