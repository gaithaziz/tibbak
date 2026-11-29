"use server";

import { z } from "zod";
import { withTenant } from "@/server/db";
import { runStaff, type StaffActor } from "@/server/action";
import {
  cancelAppointment,
  confirmAppointment,
  createAppointment,
  findSlots,
  flowAppointment,
  getBookingOptions,
  markNoShow,
  moveAppointment,
  searchPatientsForBooking,
  type PatientHit,
  type PractitionerOption,
  type ServiceOption,
} from "./service";

export type BookingOptions = { services: ServiceOption[]; practitioners: PractitionerOption[] };
export type SlotDto = { practitionerId: string; start: string; end: string };

const run = <T>(fn: (a: StaffActor) => Promise<T>) => runStaff("appointments", fn);
const runRead = <T>(fn: (a: StaffActor) => Promise<T>) => runStaff("appointments", fn, { write: false });

const iso = z.iso.datetime();

export async function getBookingOptionsAction() {
  return runRead(async (a) => ({
    ok: true as const,
    ...(await withTenant(a.clinicId, (tx) => getBookingOptions(tx, a))),
  }));
}

export async function searchPatientsAction(q: unknown) {
  const parsed = z.string().max(100).safeParse(q);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  return runRead(async (a) => ({
    ok: true as const,
    hits: (await withTenant(a.clinicId, (tx) =>
      searchPatientsForBooking(tx, a, parsed.data),
    )) satisfies PatientHit[],
  }));
}

const slotsInput = z.object({
  serviceId: z.uuid(),
  practitionerId: z.uuid().optional(),
  from: iso.optional(),
});

export async function findSlotsAction(input: unknown) {
  const parsed = slotsInput.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  return runRead(async (a) => {
    const slots = await withTenant(a.clinicId, (tx) =>
      findSlots(tx, a, {
        serviceId: parsed.data.serviceId,
        practitionerId: parsed.data.practitionerId,
        from: parsed.data.from ? new Date(parsed.data.from) : undefined,
      }),
    );
    return {
      ok: true as const,
      slots: slots.map((s): SlotDto => ({
        practitionerId: s.practitionerId,
        start: s.start.toISOString(),
        end: s.end.toISOString(),
      })),
    };
  });
}

const createInput = z.object({
  patientId: z.uuid(),
  serviceId: z.uuid(),
  practitionerId: z.uuid(),
  startsAt: iso,
  note: z
    .string()
    .trim()
    .max(500)
    .nullish()
    .transform((v) => v || null),
  reminderOptIn: z.boolean().default(true),
});

export async function createAppointmentAction(input: unknown) {
  const parsed = createInput.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  return run((a) =>
    withTenant(a.clinicId, (tx) =>
      createAppointment(tx, a, { ...parsed.data, startsAt: new Date(parsed.data.startsAt) }),
    ),
  );
}

const moveInput = z.object({ id: z.uuid(), startsAt: iso, practitionerId: z.uuid().optional() });

export async function moveAppointmentAction(input: unknown) {
  const parsed = moveInput.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  return run((a) =>
    withTenant(a.clinicId, (tx) =>
      moveAppointment(tx, a, parsed.data.id, {
        startsAt: new Date(parsed.data.startsAt),
        practitionerId: parsed.data.practitionerId,
      }),
    ),
  );
}

export async function cancelAppointmentAction(id: unknown) {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  return run((a) => withTenant(a.clinicId, (tx) => cancelAppointment(tx, a, parsed.data)));
}

export async function markNoShowAction(id: unknown) {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  return run((a) => withTenant(a.clinicId, (tx) => markNoShow(tx, a, parsed.data)));
}

export async function flowAction(id: unknown, action: unknown) {
  const parsed = z
    .object({ id: z.uuid(), action: z.enum(["arrive", "call_in", "end_session"]) })
    .safeParse({ id, action });
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  return run((a) =>
    withTenant(a.clinicId, (tx) => flowAppointment(tx, a, parsed.data.id, parsed.data.action)),
  );
}

export async function confirmAppointmentAction(id: unknown) {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  return run((a) => withTenant(a.clinicId, (tx) => confirmAppointment(tx, a, parsed.data)));
}
