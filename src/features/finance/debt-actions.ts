"use server";

import { z } from "zod";
import { parseMoneyToFils } from "@/lib/format";
import { runStaff } from "@/server/action";
import { withTenant } from "@/server/db";
import { DEBT_DIRECTIONS, EXPENSE_CATEGORIES } from "@/server/db/schema";
import { addDebt, cancelDebt, payDebt, voidDebtPayment } from "./debts";

const money = z.string().transform((v, ctx) => {
  const fils = parseMoneyToFils(v);
  if (fils === null) ctx.addIssue({ code: "custom", message: "invalid" });
  return fils ?? 0;
});
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const invalid = { ok: false as const, error: "invalid" as const };

const debtInput = z.object({
  direction: z.enum(DEBT_DIRECTIONS),
  party: z.string().min(1).max(120),
  category: z.enum(EXPENSE_CATEGORIES).nullable(),
  amount: money,
  dueDate: day.nullable(),
  note: z.string().max(300).nullable(),
});

export async function addDebtAction(raw: unknown) {
  const p = debtInput.safeParse(raw);
  if (!p.success) return invalid;
  const { amount, ...rest } = p.data;
  return runStaff("debts", (a) =>
    withTenant(a.clinicId, (tx) => addDebt(tx, a, { ...rest, amountFils: amount })),
  );
}

const payInput = z.object({ debtId: z.uuid(), amount: money, date: day });

export async function payDebtAction(raw: unknown) {
  const p = payInput.safeParse(raw);
  if (!p.success) return invalid;
  const { amount, ...rest } = p.data;
  return runStaff("debts", (a) =>
    withTenant(a.clinicId, (tx) => payDebt(tx, a, { ...rest, amountFils: amount })),
  );
}

const withReason = z.object({ id: z.uuid(), reason: z.string().max(200) });

export async function cancelDebtAction(raw: unknown) {
  const p = withReason.safeParse(raw);
  if (!p.success) return invalid;
  return runStaff("debts", (a) =>
    withTenant(a.clinicId, (tx) => cancelDebt(tx, a, p.data.id, p.data.reason)),
  );
}

export async function voidDebtPaymentAction(raw: unknown) {
  const p = withReason.safeParse(raw);
  if (!p.success) return invalid;
  return runStaff("debts", (a) =>
    withTenant(a.clinicId, (tx) => voidDebtPayment(tx, a, p.data.id, p.data.reason)),
  );
}
