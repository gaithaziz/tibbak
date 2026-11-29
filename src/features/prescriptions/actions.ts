"use server";

import { z } from "zod";
import { runStaff, type StaffActor } from "@/server/action";
import { withTenant } from "@/server/db";
import { createPrescription, voidPrescription } from "./service";

const run = <T>(fn: (a: StaffActor) => Promise<T>) => runStaff("prescriptions", fn);
const opt = z.string().nullish();

export async function createPrescriptionAction(input: unknown) {
  const p = z
    .object({
      patientId: z.uuid(),
      items: z
        .array(z.object({ drug: z.string(), dose: opt, frequency: opt, duration: opt, instructions: opt }))
        .min(1)
        .max(15),
      note: opt,
    })
    .safeParse(input);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  return run((a) =>
    withTenant(a.clinicId, (tx) => createPrescription(tx, a, p.data.patientId, p.data.items, p.data.note)),
  );
}

export async function voidPrescriptionAction(input: unknown) {
  const p = z.object({ id: z.uuid(), reason: z.string() }).safeParse(input);
  if (!p.success) return { ok: false as const, error: "reason_required" as const };
  return run((a) => withTenant(a.clinicId, (tx) => voidPrescription(tx, a, p.data.id, p.data.reason)));
}
