"use server";

import { z } from "zod";
import { whatsappLink } from "@/features/reminders/template";
import { runStaff, type StaffActor } from "@/server/action";
import { withTenant } from "@/server/db";
import { getCurrentClinic } from "@/server/tenant";
import { assignExercise, shareProgramme, stopExercise } from "./service";
import { programmeText } from "./text";

const run = <T>(fn: (a: StaffActor) => Promise<T>) => runStaff("exercises", fn);
const dose = z.number().int().nullable();

export async function assignExerciseAction(input: unknown) {
  const p = z
    .object({
      patientId: z.uuid(),
      exerciseId: z.uuid().optional(),
      custom: z.object({ name: z.string(), instructions: z.string() }).optional(),
      sets: dose,
      reps: dose,
      holdSeconds: dose,
      timesPerDay: dose,
      daysPerWeek: dose,
      note: z.string().nullable().optional(),
    })
    .safeParse(input);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  return run((a) => withTenant(a.clinicId, (tx) => assignExercise(tx, a, p.data)));
}

export async function stopExerciseAction(id: unknown) {
  const p = z.uuid().safeParse(id);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  return run(async (a) => ({ ...(await withTenant(a.clinicId, (tx) => stopExercise(tx, a, p.data))) }));
}

/** Audits the share and returns the wa.me link with the programme text (the person taps send in WhatsApp). */
export async function shareProgrammeAction(patientId: unknown) {
  const p = z.uuid().safeParse(patientId);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  const clinic = await getCurrentClinic();
  return run(async (a) => {
    const res = await withTenant(a.clinicId, (tx) => shareProgramme(tx, a, p.data));
    if (!res.ok || res.active.length === 0) return { ok: false as const, error: "empty" as const };
    return {
      ok: true as const,
      url: whatsappLink(res.phone, programmeText(clinic?.nameAr ?? "", res.active)),
    };
  });
}
