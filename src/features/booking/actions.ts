"use server";

import { z } from "zod";
import { runStaff } from "@/server/action";
import { withTenant } from "@/server/db";
import {
  approveBooking,
  declineBooking,
  saveBookingSettings,
  setServiceBookable,
  verifyOnlinePatient,
} from "./service";

const invalid = { ok: false as const, error: "invalid" as const };

export async function saveBookingSettingsAction(raw: unknown) {
  return runStaff("booking-settings", (a) => withTenant(a.clinicId, (tx) => saveBookingSettings(tx, a, raw)));
}

export async function setServiceBookableAction(raw: unknown) {
  const p = z.object({ id: z.uuid(), bookable: z.boolean() }).safeParse(raw);
  if (!p.success) return invalid;
  return runStaff("booking-settings", (a) =>
    withTenant(a.clinicId, async (tx) => {
      const r = await setServiceBookable(tx, a, p.data.id, p.data.bookable);
      return r.ok ? r : { ok: false as const, error: "not_found" as const };
    }),
  );
}

export async function decideBookingAction(raw: unknown) {
  const p = z.object({ id: z.uuid(), yes: z.boolean() }).safeParse(raw);
  if (!p.success) return invalid;
  return runStaff("booking-approvals", (a) =>
    withTenant(a.clinicId, (tx) =>
      p.data.yes ? approveBooking(tx, a, p.data.id) : declineBooking(tx, a, p.data.id),
    ),
  );
}

export async function verifyOnlinePatientAction(patientId: unknown) {
  const p = z.uuid().safeParse(patientId);
  if (!p.success) return invalid;
  return runStaff("booking-approvals", (a) =>
    withTenant(a.clinicId, (tx) => verifyOnlinePatient(tx, a, p.data)),
  );
}
