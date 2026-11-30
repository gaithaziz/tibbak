"use server";

import { z } from "zod";
import { runStaff } from "@/server/action";
import { withTenant } from "@/server/db";
import { dateKeyOf } from "@/lib/tz";
import { addChartEntry, createLabOrder, CONDITIONS, setLabDate, STATUSES } from "./service";

export async function addChartEntryAction(input: unknown) {
  const p = z
    .object({
      patientId: z.uuid(),
      tooth: z.number().int(),
      surface: z.string().nullable(),
      condition: z.enum(CONDITIONS as [string, ...string[]]),
      status: z.enum(STATUSES as [string, ...string[]]),
    })
    .safeParse(input);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  return runStaff("dental", (a) =>
    withTenant(a.clinicId, (tx) => addChartEntry(tx, a, p.data as Parameters<typeof addChartEntry>[2])),
  );
}

const labInput = z.object({
  patientId: z.uuid(),
  name: z.string().trim().min(1).max(120),
  labName: z.string().trim().max(80).nullable(),
  tooth: z.number().int().nullable(),
  dueOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
});

export async function createLabOrderAction(input: unknown) {
  const p = labInput.safeParse(input);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  return runStaff("dental", (a) => withTenant(a.clinicId, (tx) => createLabOrder(tx, a, p.data)));
}

/** "Sent today" / "received today": the day is the clinic's today, never the browser's. */
export async function setLabDateAction(input: unknown) {
  const p = z.object({ orderId: z.uuid(), which: z.enum(["sent", "received"]) }).safeParse(input);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  return runStaff("dental", (a) =>
    withTenant(a.clinicId, (tx) => setLabDate(tx, a, p.data.orderId, p.data.which, dateKeyOf(new Date()))),
  );
}
