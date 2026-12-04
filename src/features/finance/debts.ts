import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { dateKeyOf, isDateKey } from "@/lib/tz";
import { audit } from "@/server/audit";
import type { Tx } from "@/server/db";
import {
  DEBT_DIRECTIONS,
  EXPENSE_CATEGORIES,
  type DebtDirection,
  type ExpenseCategory,
  debtPayments,
  debts,
} from "@/server/db/schema";
import { grantOf } from "@/server/permissions/can";
import { ForbiddenError } from "@/server/permissions/errors";
import { addExpense, voidExpense, type Actor } from "./service";

/**
 * Debts that aren't a patient's invoice (patient debts come from open invoices, see `service.ts › debts`):
 * money the clinic owes (payable) and money someone else owes it (receivable). Owner and accountant only.
 *
 * Paying a payable also records an expense in the debt's category, dated the payment day, so the month's spending
 * stays right; voiding the payment voids that expense. Money collected on a receivable is tracked here only: it is
 * not added to the month's income (income is what patients paid through the cash box).
 */

const asMember = (a: Actor) => ({ id: a.memberId, role: a.role });
const base = (a: Actor) => ({ clinicId: a.clinicId, actorUserId: a.userId, actorRole: a.role });
const MAX_FILS = 10_000_000_000;

function assertFull(a: Actor) {
  if (grantOf(asMember(a), "finance.view")?.level !== "full") throw new ForbiddenError();
}

const validDay = (d: string) => isDateKey(d) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;

// ───────────────────────── add, cancel ─────────────────────────

export type DebtInput = {
  direction: DebtDirection;
  party: string;
  /** Required for a payable, ignored for a receivable. */
  category: ExpenseCategory | null;
  amountFils: number;
  dueDate: string | null;
  note: string | null;
};
export type AddDebtResult = { ok: true; id: string } | { ok: false; error: "invalid" };

export async function addDebt(tx: Tx, a: Actor, input: DebtInput): Promise<AddDebtResult> {
  assertFull(a);
  const party = input.party.trim().slice(0, 120);
  if (!DEBT_DIRECTIONS.includes(input.direction) || !party) return { ok: false, error: "invalid" };
  const category = input.direction === "payable" ? input.category : null;
  if (input.direction === "payable" && (!category || !EXPENSE_CATEGORIES.includes(category)))
    return { ok: false, error: "invalid" };
  if (!Number.isInteger(input.amountFils) || input.amountFils < 1 || input.amountFils > MAX_FILS)
    return { ok: false, error: "invalid" };
  if (input.dueDate !== null && !validDay(input.dueDate)) return { ok: false, error: "invalid" };
  const [row] = await tx
    .insert(debts)
    .values({
      clinicId: a.clinicId,
      direction: input.direction,
      party,
      category,
      amountFils: input.amountFils,
      dueDate: input.dueDate,
      note: input.note?.trim().slice(0, 300) || null,
      createdBy: a.memberId,
    })
    .returning({ id: debts.id });
  // Ids and amounts only: the party and note stay out of the log.
  await audit(tx, {
    ...base(a),
    action: "debt.create",
    entity: "debt",
    entityId: row.id,
    reason: `${input.direction} ${input.amountFils} fils`,
  });
  return { ok: true, id: row.id };
}

export type CancelDebtResult =
  { ok: true } | { ok: false; error: "not_found" | "reason_required" | "already_cancelled" };

/** A wrong or forgiven debt is cancelled with a reason, never deleted. Payments already made stay. */
export async function cancelDebt(tx: Tx, a: Actor, id: string, reason: string): Promise<CancelDebtResult> {
  assertFull(a);
  const why = reason.trim().slice(0, 200);
  if (!why) return { ok: false, error: "reason_required" };
  const [row] = await tx.select().from(debts).where(eq(debts.id, id)).for("update");
  if (!row) return { ok: false, error: "not_found" };
  if (row.cancelledAt) return { ok: false, error: "already_cancelled" };
  await tx.update(debts).set({ cancelledAt: new Date(), cancelReason: why }).where(eq(debts.id, id));
  await audit(tx, { ...base(a), action: "debt.cancel", entity: "debt", entityId: id, reason: why });
  return { ok: true };
}

// ───────────────────────── payments ─────────────────────────

/** What's been paid on a debt so far (voided payments don't count). */
async function paidOn(tx: Tx, debtId: string): Promise<number> {
  const [r] = await tx
    .select({ fils: sql<string>`coalesce(sum(${debtPayments.amountFils}), 0)` })
    .from(debtPayments)
    .where(and(eq(debtPayments.debtId, debtId), isNull(debtPayments.voidedAt)));
  return Number(r.fils);
}

export type PayDebtResult =
  | { ok: true; id: string }
  | { ok: false; error: "invalid" | "not_found" | "cancelled" | "too_much" | "future_date" | "no_branch" };

/** Records money paid (payable) or received (receivable) against a debt, up to what's left. */
export async function payDebt(
  tx: Tx,
  a: Actor,
  input: { debtId: string; amountFils: number; date: string },
  now = new Date(),
): Promise<PayDebtResult> {
  assertFull(a);
  if (!Number.isInteger(input.amountFils) || input.amountFils < 1 || !validDay(input.date))
    return { ok: false, error: "invalid" };
  if (input.date > dateKeyOf(now)) return { ok: false, error: "future_date" };
  // Locked so two payments at once can't both fit in what's left.
  const [debt] = await tx.select().from(debts).where(eq(debts.id, input.debtId)).for("update");
  if (!debt) return { ok: false, error: "not_found" };
  if (debt.cancelledAt) return { ok: false, error: "cancelled" };
  if (input.amountFils > debt.amountFils - (await paidOn(tx, debt.id)))
    return { ok: false, error: "too_much" };

  let expenseId: string | null = null;
  if (debt.direction === "payable") {
    const spent = await addExpense(
      tx,
      a,
      { category: debt.category!, amountFils: input.amountFils, date: input.date, note: debt.party },
      now,
    );
    if (!spent.ok) return { ok: false, error: spent.error };
    expenseId = spent.id;
  }
  const [row] = await tx
    .insert(debtPayments)
    .values({
      clinicId: a.clinicId,
      debtId: debt.id,
      amountFils: input.amountFils,
      date: input.date,
      expenseId,
      createdBy: a.memberId,
    })
    .returning({ id: debtPayments.id });
  await audit(tx, {
    ...base(a),
    action: "debt.payment",
    entity: "debt",
    entityId: debt.id,
    reason: `${input.amountFils} fils`,
  });
  return { ok: true, id: row.id };
}

export type VoidDebtPaymentResult =
  { ok: true } | { ok: false; error: "not_found" | "reason_required" | "already_void" };

/** A mistaken payment is voided with a reason (and its expense with it); the debt is open again for that amount. */
export async function voidDebtPayment(
  tx: Tx,
  a: Actor,
  paymentId: string,
  reason: string,
): Promise<VoidDebtPaymentResult> {
  assertFull(a);
  const why = reason.trim().slice(0, 200);
  if (!why) return { ok: false, error: "reason_required" };
  const [row] = await tx.select().from(debtPayments).where(eq(debtPayments.id, paymentId)).for("update");
  if (!row) return { ok: false, error: "not_found" };
  if (row.voidedAt) return { ok: false, error: "already_void" };
  await tx
    .update(debtPayments)
    .set({ voidedAt: new Date(), voidReason: why })
    .where(eq(debtPayments.id, paymentId));
  if (row.expenseId) {
    const res = await voidExpense(tx, a, row.expenseId, why);
    // Already voided from the expenses list: nothing more to undo.
    if (!res.ok && res.error !== "already_void") throw new Error(`debt payment expense: ${res.error}`);
  }
  await audit(tx, {
    ...base(a),
    action: "debt.payment_void",
    entity: "debt",
    entityId: row.debtId,
    reason: `${row.amountFils} fils: ${why}`,
  });
  return { ok: true };
}

// ───────────────────────── list ─────────────────────────

export type DebtPaymentRow = { id: string; amountFils: number; date: string; voided: boolean };
export type DebtRowView = {
  id: string;
  direction: DebtDirection;
  party: string;
  category: ExpenseCategory | null;
  amountFils: number;
  paidFils: number;
  remainingFils: number;
  dueDate: string | null;
  /** Due date passed with money still left. */
  overdue: boolean;
  note: string | null;
  cancelled: boolean;
  payments: DebtPaymentRow[];
};
export type DebtsView = {
  payable: DebtRowView[];
  receivable: DebtRowView[];
  totals: Record<DebtDirection, { remainingFils: number; overdueFils: number }>;
};

/**
 * Every non-patient debt, open ones first (overdue, then by due date), then settled and cancelled ones. Totals
 * count open debts only.
 */
export async function listDebts(tx: Tx, a: Actor, now = new Date()): Promise<DebtsView> {
  assertFull(a);
  const today = dateKeyOf(now);
  const rows = await tx.select().from(debts).orderBy(desc(debts.createdAt));
  const pays = rows.length
    ? await tx
        .select()
        .from(debtPayments)
        .where(
          inArray(
            debtPayments.debtId,
            rows.map((r) => r.id),
          ),
        )
        .orderBy(asc(debtPayments.date), asc(debtPayments.createdAt))
    : [];

  const view: DebtsView = {
    payable: [],
    receivable: [],
    totals: {
      payable: { remainingFils: 0, overdueFils: 0 },
      receivable: { remainingFils: 0, overdueFils: 0 },
    },
  };
  for (const d of rows) {
    const mine = pays.filter((p) => p.debtId === d.id);
    const paidFils = mine.filter((p) => !p.voidedAt).reduce((s, p) => s + p.amountFils, 0);
    const cancelled = Boolean(d.cancelledAt);
    const remainingFils = cancelled ? 0 : Math.max(0, d.amountFils - paidFils);
    const overdue = remainingFils > 0 && d.dueDate !== null && d.dueDate < today;
    view[d.direction].push({
      id: d.id,
      direction: d.direction,
      party: d.party,
      category: d.category,
      amountFils: d.amountFils,
      paidFils,
      remainingFils,
      dueDate: d.dueDate,
      overdue,
      note: d.note,
      cancelled,
      payments: mine.map((p) => ({
        id: p.id,
        amountFils: p.amountFils,
        date: p.date,
        voided: Boolean(p.voidedAt),
      })),
    });
    view.totals[d.direction].remainingFils += remainingFils;
    if (overdue) view.totals[d.direction].overdueFils += remainingFils;
  }
  const rank = (r: DebtRowView) => (r.remainingFils > 0 ? (r.overdue ? 0 : 1) : 2);
  const order = (x: DebtRowView, y: DebtRowView) =>
    rank(x) - rank(y) || (x.dueDate ?? "9999").localeCompare(y.dueDate ?? "9999");
  view.payable.sort(order);
  view.receivable.sort(order);
  return view;
}
