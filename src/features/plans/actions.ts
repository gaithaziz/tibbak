"use server";

import { z } from "zod";
import { parseMoneyToFils } from "@/lib/format";
import { runStaff, type StaffActor } from "@/server/action";
import { withTenant } from "@/server/db";
import { addItem, addItemToLatestPlan, createPlan, setItemStatus } from "./service";

const run = <T>(fn: (a: StaffActor) => Promise<T>) => runStaff("plans", fn);
const invalid = { ok: false as const, error: "invalid" as const };

export async function createPlanAction(input: unknown) {
  const p = z.object({ patientId: z.uuid(), title: z.string().trim().min(1).max(120) }).safeParse(input);
  if (!p.success) return invalid;
  return run((a) => withTenant(a.clinicId, (tx) => createPlan(tx, a, p.data.patientId, p.data.title)));
}

export async function addItemAction(input: unknown) {
  const p = z
    .object({
      planId: z.uuid(),
      phase: z.number().int().min(1).max(20),
      description: z.string().trim().min(1).max(200),
      tooth: z.string().max(80).nullable(),
      price: z.string().transform((v, ctx) => {
        const fils = parseMoneyToFils(v);
        if (fils === null) ctx.addIssue({ code: "custom", message: "invalid" });
        return fils ?? 0;
      }),
    })
    .safeParse(input);
  if (!p.success) return invalid;
  const { planId, price, ...rest } = p.data;
  return run((a) => withTenant(a.clinicId, (tx) => addItem(tx, a, planId, { ...rest, priceFils: price })));
}

export async function setItemStatusAction(input: unknown) {
  const p = z.object({ itemId: z.uuid(), status: z.enum(["planned", "done", "cancelled"]) }).safeParse(input);
  if (!p.success) return invalid;
  return run((a) => withTenant(a.clinicId, (tx) => setItemStatus(tx, a, p.data.itemId, p.data.status)));
}

export async function addToPlanAction(input: unknown) {
  const p = z
    .object({
      patientId: z.uuid(),
      description: z.string().trim().min(1).max(200),
      tooth: z.string().max(80).nullable(),
      price: z.string().transform((v, ctx) => {
        const fils = parseMoneyToFils(v);
        if (fils === null) ctx.addIssue({ code: "custom", message: "invalid" });
        return fils ?? 0;
      }),
    })
    .safeParse(input);
  if (!p.success) return invalid;
  const { patientId, price, ...rest } = p.data;
  return run((a) =>
    withTenant(a.clinicId, (tx) =>
      addItemToLatestPlan(tx, a, patientId, { ...rest, phase: 1, priceFils: price }),
    ),
  );
}

/** The appointment was just booked for this item: link them (planned → booked). */
export async function linkPlanItemAction(input: unknown) {
  const p = z.object({ itemId: z.uuid(), appointmentId: z.uuid() }).safeParse(input);
  if (!p.success) return invalid;
  return run((a) =>
    withTenant(a.clinicId, (tx) =>
      setItemStatus(tx, a, p.data.itemId, "booked", { appointmentId: p.data.appointmentId }),
    ),
  );
}
