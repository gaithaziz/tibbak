"use server";

import { z } from "zod";
import { runStaff } from "@/server/action";
import { withTenant } from "@/server/db";
import { dateKeyOf } from "@/lib/tz";
import type { ToothStatus } from "@/server/db/schema";
import {
  addChartEntry,
  archiveCondition,
  createLabOrder,
  saveCondition,
  setLabDate,
  STATUSES,
} from "./service";

export async function addChartEntryAction(input: unknown) {
  const p = z
    .object({
      patientId: z.uuid(),
      tooth: z.string().max(80),
      conditionId: z.uuid(),
      status: z.enum(STATUSES as [ToothStatus, ...ToothStatus[]]),
      note: z.string().max(300).nullish(),
    })
    .safeParse(input);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  return runStaff("dental", (a) => withTenant(a.clinicId, (tx) => addChartEntry(tx, a, p.data)));
}

/** Adds a tooth condition to the clinic's list (no id) or renames and recolours one. */
export async function saveConditionAction(input: unknown) {
  const p = z
    .object({ id: z.uuid().optional(), name: z.string().max(80), colour: z.string().max(7) })
    .safeParse(input);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  return runStaff("dental", (a) => withTenant(a.clinicId, (tx) => saveCondition(tx, a, p.data)));
}

export async function archiveConditionAction(id: unknown) {
  const p = z.uuid().safeParse(id);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  return runStaff("dental", (a) => withTenant(a.clinicId, (tx) => archiveCondition(tx, a, p.data)));
}

const labInput = z.object({
  patientId: z.uuid(),
  name: z.string().trim().min(1).max(120),
  labName: z.string().trim().max(80).nullable(),
  tooth: z.string().max(80).nullable(),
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
