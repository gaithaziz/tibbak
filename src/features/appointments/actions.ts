"use server";

import { z } from "zod";
import { withTenant } from "@/server/db";
import { getStaffContext } from "@/server/session";
import {
  cancelAppointment,
  createAppointment,
  findSlots,
  flowAppointment,
  ForbiddenError,
  getBookingOptions,
  markNoShow,
  moveAppointment,
  searchPatientsForBooking,
  type Actor,
  type PatientHit,
  type PractitionerOption,
  type ServiceOption,
} from "./service";

type Failure = { ok: false; error: "forbidden" | "signed_out" | "invalid" | "unknown" };
export type BookingOptions = { services: ServiceOption[]; practitioners: PractitionerOption[] };
export type SlotDto = { practitionerId: string; start: string; end: string };

async function actor(): Promise<Actor | null> {
  const ctx = await getStaffContext();
  if (ctx.kind !== "ok") return null;
  return { clinicId: ctx.clinic.id, userId: ctx.user.id, memberId: ctx.member.id, role: ctx.member.role };
}

async function run<T>(fn: (a: Actor) => Promise<T>): Promise<T | Failure> {
  const a = await actor();
  if (!a) return { ok: false, error: "signed_out" };
  try {
    return await fn(a);
  } catch (error) {
    if (error instanceof ForbiddenError) return { ok: false, error: "forbidden" };
    // No patient data in logs: only the error type.
    console.error("appointments action failed:", error instanceof Error ? error.name : "unknown");
    return { ok: false, error: "unknown" };
  }
}

const iso = z.iso.datetime();

export async function getBookingOptionsAction() {
  return run(async (a) => ({
    ok: true as const,
    ...(await withTenant(a.clinicId, (tx) => getBookingOptions(tx, a))),
  }));
}

export async function searchPatientsAction(q: unknown) {
  const parsed = z.string().max(100).safeParse(q);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  return run(async (a) => ({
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
  return run(async (a) => {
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
