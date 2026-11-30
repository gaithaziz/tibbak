"use server";

import { z } from "zod";
import { parseMoneyToFils } from "@/lib/format";
import { runStaff } from "@/server/action";
import { withTenant } from "@/server/db";
import { EXPENSE_CATEGORIES } from "@/server/db/schema";
import { addExpense, addRecurring, recordRecurring, setRecurringActive, voidExpense } from "./service";

const expense = z.object({
  category: z.enum(EXPENSE_CATEGORIES),
  amount: z.string().transform((v, ctx) => {
    const fils = parseMoneyToFils(v);
    if (fils === null) ctx.addIssue({ code: "custom", message: "invalid" });
    return fils ?? 0;
  }),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().max(300).nullable(),
});

export async function addExpenseAction(raw: unknown) {
  const p = expense.safeParse(raw);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  const { amount, ...rest } = p.data;
  return runStaff("expenses", (a) =>
    withTenant(a.clinicId, (tx) => addExpense(tx, a, { ...rest, amountFils: amount })),
  );
}

const voidInput = z.object({ id: z.uuid(), reason: z.string().max(200) });

export async function voidExpenseAction(raw: unknown) {
  const p = voidInput.safeParse(raw);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  return runStaff("expenses", (a) =>
    withTenant(a.clinicId, (tx) => voidExpense(tx, a, p.data.id, p.data.reason)),
  );
}

const recurring = z.object({
  category: z.enum(EXPENSE_CATEGORIES),
  amount: z.string().transform((v, ctx) => {
    const fils = parseMoneyToFils(v);
    if (fils === null) ctx.addIssue({ code: "custom", message: "invalid" });
    return fils ?? 0;
  }),
  dayOfMonth: z.number().int().min(1).max(28),
  note: z.string().min(1).max(120),
});

export async function addRecurringAction(raw: unknown) {
  const p = recurring.safeParse(raw);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  const { amount, ...rest } = p.data;
  return runStaff("recurring", (a) =>
    withTenant(a.clinicId, (tx) => addRecurring(tx, a, { ...rest, amountFils: amount })),
  );
}

const toggle = z.object({ id: z.uuid(), active: z.boolean() });

export async function setRecurringActiveAction(raw: unknown) {
  const p = toggle.safeParse(raw);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  return runStaff("recurring", (a) =>
    withTenant(a.clinicId, async (tx) => {
      const r = await setRecurringActive(tx, a, p.data.id, p.data.active);
      return r.ok ? r : { ok: false as const, error: "not_found" as const };
    }),
  );
}

const record = z.object({ id: z.uuid(), month: z.string().regex(/^\d{4}-\d{2}$/) });

export async function recordRecurringAction(raw: unknown) {
  const p = record.safeParse(raw);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  return runStaff("recurring", (a) =>
    withTenant(a.clinicId, (tx) => recordRecurring(tx, a, p.data.id, p.data.month)),
  );
}
