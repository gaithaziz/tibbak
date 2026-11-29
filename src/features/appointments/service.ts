import { and, asc, desc, eq, gt, gte, inArray, isNull, lt, ne } from "drizzle-orm";
import { audit } from "@/server/audit";
import { mainBranch } from "@/server/branch";
import type { Tx } from "@/server/db";
import { appointments, members, messages, patients, services, users } from "@/server/db/schema";
import { can, grantOf } from "@/server/permissions/can";
import type { RoleKey } from "@/server/permissions/matrix";
import { patientSearchCondition } from "@/features/patients/service";
import { dayBounds } from "@/lib/tz";
import { addVisitToInvoice } from "@/features/billing/service";
import { consumePackageSession } from "@/features/packages/service";
import { findFreeSlots, type Hours, type Slot } from "./slots";
import { ACTIVE_STATUSES, canMove, nextStatus } from "./state";

export type Actor = { clinicId: string; userId: string; memberId: string; role: RoleKey };

import { ForbiddenError } from "@/server/permissions/errors";

export { ForbiddenError };

type Member = { id: string; role: RoleKey };
const asMember = (a: Actor): Member => ({ id: a.memberId, role: a.role });
const base = (a: Actor) => ({ clinicId: a.clinicId, actorUserId: a.userId, actorRole: a.role });

/** Whether this actor sees all appointments or only their own; null = no access at all. */
function viewScope(a: Actor): "all" | "own" | null {
  const grant = grantOf(asMember(a), "appointments.view_book");
  if (!grant) return null;
  return grant.level === "own" ? "own" : "all";
}

function requireView(a: Actor): "all" | "own" {
  const scope = viewScope(a);
  if (!scope) throw new ForbiddenError();
  return scope;
}

/** Booking for a practitioner: `own` grants only allow booking for oneself. */
function assertCanBook(a: Actor, practitionerId: string) {
  if (
    !can(asMember(a), "appointments.view_book", {
      mode: "write",
      ownedByMember: practitionerId === a.memberId,
    })
  ) {
    throw new ForbiddenError();
  }
}

function assertCanMoveCancel(a: Actor, practitionerId: string) {
  if (
    !can(asMember(a), "appointments.move_cancel", {
      mode: "write",
      ownedByMember: practitionerId === a.memberId,
    })
  ) {
    throw new ForbiddenError();
  }
}

/** Postgres exclusion violation (the double-booking constraint), whether or not the driver wraps it. */
function isOverlapViolation(error: unknown): boolean {
  for (
    let e = error as { code?: string; cause?: unknown } | undefined, i = 0;
    e && i < 4;
    e = e.cause as typeof e, i++
  ) {
    if (e.code === "23P01") return true;
  }
  return false;
}

export type PractitionerOption = { memberId: string; name: string };
export type ServiceOption = {
  id: string;
  nameAr: string;
  nameEn: string | null;
  durationMin: number;
  priceFils: number;
};

export async function getBookingOptions(tx: Tx, a: Actor) {
  const scope = requireView(a);
  const [serviceRows, practitionerRows] = await Promise.all([
    tx
      .select({
        id: services.id,
        nameAr: services.nameAr,
        nameEn: services.nameEn,
        durationMin: services.durationMin,
        priceFils: services.priceFils,
      })
      .from(services)
      .where(eq(services.active, true))
      .orderBy(asc(services.nameAr)),
    tx
      .select({ memberId: members.id, name: users.name })
      .from(members)
      .innerJoin(users, eq(users.id, members.userId))
      .where(and(eq(members.isPractitioner, true), eq(members.status, "active")))
      .orderBy(asc(members.createdAt)),
  ]);
  const practitioners =
    scope === "own" ? practitionerRows.filter((p) => p.memberId === a.memberId) : practitionerRows;
  return { services: serviceRows as ServiceOption[], practitioners: practitioners as PractitionerOption[] };
}

/** Opening hours for the calendar and slot finder (any role that can see appointments). */
export async function getWorkingHours(tx: Tx, a: Actor): Promise<Hours> {
  requireView(a);
  return (await mainBranch(tx))?.workingHours ?? {};
}

export type AppointmentView = {
  id: string;
  status: (typeof appointments.$inferSelect)["status"];
  startsAt: Date;
  endsAt: Date;
  practitionerId: string;
  patient: { id: string; nameAr: string; nameEn: string | null; fileNo: number; allergies: string[] };
  service: { id: string; nameAr: string; nameEn: string | null };
  note: string | null;
  arrivedAt: Date | null;
};

/** Appointments overlapping [from, to), without cancelled ones. Doctors see only their own. */
export async function listAppointments(
  tx: Tx,
  a: Actor,
  range: { from: Date; to: Date },
): Promise<AppointmentView[]> {
  const scope = requireView(a);
  const rows = await tx
    .select({
      id: appointments.id,
      status: appointments.status,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      practitionerId: appointments.practitionerId,
      note: appointments.note,
      arrivedAt: appointments.arrivedAt,
      patientId: patients.id,
      patientNameAr: patients.nameAr,
      patientNameEn: patients.nameEn,
      fileNo: patients.fileNo,
      alerts: patients.alerts,
      serviceId: services.id,
      serviceNameAr: services.nameAr,
      serviceNameEn: services.nameEn,
    })
    .from(appointments)
    .innerJoin(patients, eq(patients.id, appointments.patientId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .where(
      and(
        isNull(appointments.deletedAt),
        ne(appointments.status, "cancelled"),
        lt(appointments.startsAt, range.to),
        gt(appointments.endsAt, range.from),
        scope === "own" ? eq(appointments.practitionerId, a.memberId) : undefined,
      ),
    )
    .orderBy(asc(appointments.startsAt));
  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    startsAt: r.startsAt,
    endsAt: r.endsAt,
    practitionerId: r.practitionerId,
    note: r.note,
    arrivedAt: r.arrivedAt,
    patient: {
      id: r.patientId,
      nameAr: r.patientNameAr,
      nameEn: r.patientNameEn,
      fileNo: r.fileNo,
      allergies: r.alerts.allergies,
    },
    service: { id: r.serviceId, nameAr: r.serviceNameAr, nameEn: r.serviceNameEn },
  }));
}

/** The local calendar day `YYYY-MM-DD` (Asia/Amman). */
export function listDay(tx: Tx, a: Actor, dateKey: string) {
  const { start, end } = dayBounds(dateKey);
  return listAppointments(tx, a, { from: start, to: end });
}

export type BookResult =
  | { ok: true; id: string }
  | {
      ok: false;
      error: "overlap" | "patient_not_found" | "service_not_found" | "practitioner_not_found" | "no_branch";
    };

async function hasOverlap(tx: Tx, practitionerId: string, start: Date, end: Date, exceptId?: string) {
  const rows = await tx
    .select({ id: appointments.id })
    .from(appointments)
    .where(
      and(
        eq(appointments.practitionerId, practitionerId),
        isNull(appointments.deletedAt),
        inArray(appointments.status, [...ACTIVE_STATUSES]),
        lt(appointments.startsAt, end),
        gt(appointments.endsAt, start),
        exceptId ? ne(appointments.id, exceptId) : undefined,
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export async function createAppointment(
  tx: Tx,
  a: Actor,
  input: {
    patientId: string;
    serviceId: string;
    practitionerId: string;
    startsAt: Date;
    note?: string | null;
    reminderOptIn?: boolean;
  },
): Promise<BookResult> {
  assertCanBook(a, input.practitionerId);
  const [[patient], [service], [practitioner], branch] = await Promise.all([
    tx
      .select({ id: patients.id })
      .from(patients)
      .where(and(eq(patients.id, input.patientId), isNull(patients.deletedAt))),
    tx
      .select()
      .from(services)
      .where(and(eq(services.id, input.serviceId), eq(services.active, true))),
    tx
      .select({ id: members.id })
      .from(members)
      .where(
        and(
          eq(members.id, input.practitionerId),
          eq(members.isPractitioner, true),
          eq(members.status, "active"),
        ),
      ),
    mainBranch(tx),
  ]);
  if (!patient) return { ok: false, error: "patient_not_found" };
  if (!service) return { ok: false, error: "service_not_found" };
  if (!practitioner) return { ok: false, error: "practitioner_not_found" };
  if (!branch) return { ok: false, error: "no_branch" };

  const endsAt = new Date(input.startsAt.getTime() + service.durationMin * 60_000);
  if (await hasOverlap(tx, input.practitionerId, input.startsAt, endsAt))
    return { ok: false, error: "overlap" };
  try {
    // A savepoint, so a constraint violation (a race with another booking) doesn't abort the caller's transaction.
    const id = await tx.transaction(async (sp) => {
      const [row] = await sp
        .insert(appointments)
        .values({
          clinicId: a.clinicId,
          branchId: branch.id,
          patientId: input.patientId,
          practitionerId: input.practitionerId,
          serviceId: input.serviceId,
          startsAt: input.startsAt,
          endsAt,
          note: input.note ?? null,
          reminderOptIn: input.reminderOptIn ?? true,
          source: "staff",
          createdBy: a.memberId,
        })
        .returning({ id: appointments.id });
      return row.id;
    });
    await audit(tx, {
      ...base(a),
      action: "appointment.create",
      entity: "appointment",
      entityId: id,
      patientId: input.patientId,
    });
    return { ok: true, id };
  } catch (error) {
    if (isOverlapViolation(error)) return { ok: false, error: "overlap" };
    throw error;
  }
}

async function load(tx: Tx, id: string) {
  const [row] = await tx
    .select()
    .from(appointments)
    .where(and(eq(appointments.id, id), isNull(appointments.deletedAt)));
  return row ?? null;
}

export type ChangeResult =
  | { ok: true }
  | { ok: false; error: "not_found" | "overlap" | "invalid_state" | "practitioner_not_found" | "too_early" };

export async function moveAppointment(
  tx: Tx,
  a: Actor,
  id: string,
  to: { startsAt: Date; practitionerId?: string },
): Promise<ChangeResult> {
  const appt = await load(tx, id);
  if (!appt) return { ok: false, error: "not_found" };
  const practitionerId = to.practitionerId ?? appt.practitionerId;
  // `own` grants: the appointment and its new practitioner must both be the actor's.
  assertCanMoveCancel(a, appt.practitionerId);
  assertCanMoveCancel(a, practitionerId);
  if (!canMove(appt.status)) return { ok: false, error: "invalid_state" };
  if (practitionerId !== appt.practitionerId) {
    const [p] = await tx
      .select({ id: members.id })
      .from(members)
      .where(
        and(eq(members.id, practitionerId), eq(members.isPractitioner, true), eq(members.status, "active")),
      );
    if (!p) return { ok: false, error: "practitioner_not_found" };
  }
  const endsAt = new Date(to.startsAt.getTime() + (appt.endsAt.getTime() - appt.startsAt.getTime()));
  if (await hasOverlap(tx, practitionerId, to.startsAt, endsAt, id)) return { ok: false, error: "overlap" };
  try {
    await tx.transaction((sp) =>
      sp
        .update(appointments)
        // A moved appointment needs the patient to reconfirm the new time, and any reminder already sent is stale.
        .set({ startsAt: to.startsAt, endsAt, practitionerId, status: "booked", confirmedAt: null })
        .where(eq(appointments.id, id)),
    );
  } catch (error) {
    if (isOverlapViolation(error)) return { ok: false, error: "overlap" };
    throw error;
  }
  await tx
    .update(messages)
    .set({ status: "pending_manual", sentAt: null, sentBy: null })
    .where(and(eq(messages.appointmentId, id), eq(messages.status, "sent_manual")));
  await audit(tx, {
    ...base(a),
    action: "appointment.move",
    entity: "appointment",
    entityId: id,
    patientId: appt.patientId,
  });
  return { ok: true };
}

async function transition(
  tx: Tx,
  a: Actor,
  id: string,
  action: "cancel" | "no_show",
  now: Date,
): Promise<ChangeResult> {
  const appt = await load(tx, id);
  if (!appt) return { ok: false, error: "not_found" };
  assertCanMoveCancel(a, appt.practitionerId);
  const next = nextStatus(appt.status, action);
  if (!next) return { ok: false, error: "invalid_state" };
  if (action === "no_show" && now < appt.startsAt) return { ok: false, error: "too_early" };
  await tx.update(appointments).set({ status: next }).where(eq(appointments.id, id));
  await audit(tx, {
    ...base(a),
    action: `appointment.${action}`,
    entity: "appointment",
    entityId: id,
    patientId: appt.patientId,
  });
  return { ok: true };
}

export const cancelAppointment = (tx: Tx, a: Actor, id: string, now = new Date()) =>
  transition(tx, a, id, "cancel", now);
export const markNoShow = (tx: Tx, a: Actor, id: string, now = new Date()) =>
  transition(tx, a, id, "no_show", now);

export type PatientHit = {
  id: string;
  nameAr: string;
  nameEn: string | null;
  phone: string;
  fileNo: number;
  allergies: string[];
};

/** Patient search for the booking dialog: any role that can book, up to 8 results. */
export async function searchPatientsForBooking(tx: Tx, a: Actor, q: string): Promise<PatientHit[]> {
  requireView(a);
  const query = q.trim();
  if (query.length < 2) return [];
  const rows = await tx
    .select({
      id: patients.id,
      nameAr: patients.nameAr,
      nameEn: patients.nameEn,
      phone: patients.phone,
      fileNo: patients.fileNo,
      alerts: patients.alerts,
    })
    .from(patients)
    .where(and(isNull(patients.deletedAt), patientSearchCondition(query)))
    .orderBy(asc(patients.nameAr))
    .limit(8);
  return rows.map(({ alerts, ...r }) => ({ ...r, allergies: alerts.allergies }));
}

/** The next free slots for a service, across practitioners (or one). */
export async function findSlots(
  tx: Tx,
  a: Actor,
  input: { serviceId: string; practitionerId?: string; from?: Date; count?: number },
): Promise<Slot[]> {
  const scope = requireView(a);
  const [service] = await tx
    .select()
    .from(services)
    .where(and(eq(services.id, input.serviceId), eq(services.active, true)));
  if (!service) return [];
  const { practitioners } = await getBookingOptions(tx, a);
  let ids = practitioners.map((p) => p.memberId);
  if (input.practitionerId) ids = ids.filter((id) => id === input.practitionerId);
  if (scope === "own") ids = ids.filter((id) => id === a.memberId);
  if (ids.length === 0) return [];

  const from = input.from ?? new Date();
  const horizon = new Date(from.getTime() + 31 * 24 * 60 * 60_000);
  const busyRows = await tx
    .select({
      practitionerId: appointments.practitionerId,
      start: appointments.startsAt,
      end: appointments.endsAt,
    })
    .from(appointments)
    .where(
      and(
        inArray(appointments.practitionerId, ids),
        isNull(appointments.deletedAt),
        inArray(appointments.status, [...ACTIVE_STATUSES]),
        gte(appointments.endsAt, from),
        lt(appointments.startsAt, horizon),
      ),
    );
  return findFreeSlots({
    from,
    practitionerIds: ids,
    hours: await getWorkingHours(tx, a),
    busy: busyRows,
    durationMin: service.durationMin,
    count: input.count ?? 3,
  });
}

export type FlowAction = "arrive" | "call_in" | "end_session";

const FLOW_STAMP = { arrive: "arrivedAt", call_in: "startedAt", end_session: "endedAt" } as const;

/**
 * Reception flow (Today screen): arrived → called in → session ended. Needs `appointments.view_book`
 * for write (doctors: only their own appointments). Stamps arrived_at / started_at / ended_at.
 */
export async function flowAppointment(
  tx: Tx,
  a: Actor,
  id: string,
  action: FlowAction,
  now = new Date(),
): Promise<ChangeResult> {
  const appt = await load(tx, id);
  if (!appt) return { ok: false, error: "not_found" };
  assertCanBook(a, appt.practitionerId);
  const next = nextStatus(appt.status, action);
  if (!next) return { ok: false, error: "invalid_state" };
  await tx
    .update(appointments)
    .set({ status: next, [FLOW_STAMP[action]]: now })
    .where(eq(appointments.id, id));
  await audit(tx, {
    ...base(a),
    action: `appointment.${action}`,
    entity: "appointment",
    entityId: id,
    patientId: appt.patientId,
  });
  if (action === "end_session") {
    // Completing a visit uses a session from the patient's package for this service, or else bills it:
    // creates or extends the patient's open invoice.
    const visit = { appointmentId: id, patientId: appt.patientId, serviceId: appt.serviceId };
    if (!(await consumePackageSession(tx, a, visit, now))) await addVisitToInvoice(tx, a, visit);
  }
  return { ok: true };
}

/** The first free slot for the shortest active service, for the Today summary. */
export async function firstFreeSlot(tx: Tx, a: Actor, from = new Date()): Promise<Slot | null> {
  requireView(a);
  const [shortest] = await tx
    .select({ id: services.id })
    .from(services)
    .where(eq(services.active, true))
    .orderBy(asc(services.durationMin))
    .limit(1);
  if (!shortest) return null;
  return (await findSlots(tx, a, { serviceId: shortest.id, from, count: 1 }))[0] ?? null;
}

/** Staff confirm an appointment by hand (the patient replied or phoned): booked → confirmed. */
export async function confirmAppointment(
  tx: Tx,
  a: Actor,
  id: string,
  now = new Date(),
): Promise<ChangeResult> {
  const appt = await load(tx, id);
  if (!appt) return { ok: false, error: "not_found" };
  assertCanBook(a, appt.practitionerId);
  const next = nextStatus(appt.status, "confirm");
  if (!next) return { ok: false, error: "invalid_state" };
  await tx.update(appointments).set({ status: next, confirmedAt: now }).where(eq(appointments.id, id));
  await audit(tx, {
    ...base(a),
    action: "appointment.confirm",
    entity: "appointment",
    entityId: id,
    patientId: appt.patientId,
  });
  return { ok: true };
}

export type PatientAppointment = {
  id: string;
  startsAt: Date;
  status: (typeof appointments.$inferSelect)["status"];
  serviceName: string;
  doctorName: string;
};

/** A patient's appointments, newest first, for the side panel. Doctors (own scope) only see their own. */
export async function listPatientAppointments(
  tx: Tx,
  a: Actor,
  patientId: string,
  limit = 8,
): Promise<PatientAppointment[]> {
  const scope = requireView(a);
  const rows = await tx
    .select({
      id: appointments.id,
      startsAt: appointments.startsAt,
      status: appointments.status,
      serviceName: services.nameAr,
      doctorName: users.name,
    })
    .from(appointments)
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .innerJoin(members, eq(members.id, appointments.practitionerId))
    .innerJoin(users, eq(users.id, members.userId))
    .where(
      and(
        eq(appointments.patientId, patientId),
        isNull(appointments.deletedAt),
        ne(appointments.status, "cancelled"),
        scope === "own" ? eq(appointments.practitionerId, a.memberId) : undefined,
      ),
    )
    .orderBy(desc(appointments.startsAt))
    .limit(limit);
  return rows;
}
