import { migrate } from "drizzle-orm/postgres-js/migrator";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, runAsTenant, type Db } from "@/server/db";
import { auditLog, branches, clinics, expenses, members, users } from "@/server/db/schema";
import { purgeClinics } from "@/server/db/test-cleanup";
import { uuidv7 } from "@/server/db/uuid";
import { ForbiddenError } from "@/server/permissions/errors";
import type { RoleKey } from "@/server/permissions/matrix";
import { addDebt, cancelDebt, listDebts, payDebt, voidDebtPayment } from "./debts";
import { financeMonth } from "./service";

const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DATABASE_URL_MIGRATOR;
const NOW = new Date("2030-03-10T09:00:00Z");

describe.skipIf(!appUrl || !ownerUrl)("other debts (real Postgres)", () => {
  let owner: Db;
  let app: Db;
  const clinicA = uuidv7();
  const clinicB = uuidv7();
  const people: Record<string, { member: string; user: string; role: RoleKey; clinic: string }> = {
    own: { member: uuidv7(), user: uuidv7(), role: "owner", clinic: clinicA },
    acc: { member: uuidv7(), user: uuidv7(), role: "accountant", clinic: clinicA },
    rec: { member: uuidv7(), user: uuidv7(), role: "receptionist", clinic: clinicA },
    doc: { member: uuidv7(), user: uuidv7(), role: "doctor", clinic: clinicA },
    ownB: { member: uuidv7(), user: uuidv7(), role: "owner", clinic: clinicB },
  };
  const actor = (k: keyof typeof people) => ({
    clinicId: people[k].clinic,
    userId: people[k].user,
    memberId: people[k].member,
    role: people[k].role,
  });
  const as = <T>(clinic: string, fn: Parameters<typeof runAsTenant<T>>[2]) => runAsTenant(app, clinic, fn);
  const lab = {
    direction: "payable" as const,
    party: "مختبر الأسنان",
    category: "lab" as const,
    amountFils: 120_000,
    dueDate: "2030-03-01",
    note: "تيجان آذار",
  };
  const insurer = {
    direction: "receivable" as const,
    party: "شركة تأمين",
    category: null,
    amountFils: 300_000,
    dueDate: null,
    note: null,
  };

  beforeAll(async () => {
    owner = createDb(ownerUrl!, { max: 1 });
    app = createDb(appUrl!, { max: 1 });
    await migrate(owner, { migrationsFolder: "./drizzle" });
    for (const c of [clinicA, clinicB]) {
      await owner.insert(clinics).values({ id: c, slug: `db-${c.slice(-8)}`, nameAr: "عيادة" });
      await owner.insert(branches).values({ clinicId: c, name: "الرئيسي" });
    }
    for (const p of Object.values(people)) {
      await owner.insert(users).values({ id: p.user, name: "موظف", email: `${p.user}@t.test` });
      await owner
        .insert(members)
        .values({ id: p.member, clinicId: p.clinic, userId: p.user, role: p.role, status: "active" });
    }
  });

  afterAll(async () => {
    await purgeClinics(owner, [clinicA, clinicB]);
    await owner.$client.end();
    await app.$client.end();
  });

  it("lets only the owner and accountant add debts, and validates them", async () => {
    for (const k of ["rec", "doc"] as const)
      await expect(as(clinicA, (tx) => addDebt(tx, actor(k), lab))).rejects.toBeInstanceOf(ForbiddenError);
    const bad = (over: object) => as(clinicA, (tx) => addDebt(tx, actor("own"), { ...lab, ...over }));
    expect(await bad({ party: "  " })).toEqual({ ok: false, error: "invalid" });
    expect(await bad({ amountFils: 0 })).toEqual({ ok: false, error: "invalid" });
    expect(await bad({ category: null })).toEqual({ ok: false, error: "invalid" });
    expect(await bad({ dueDate: "2030-02-30" })).toEqual({ ok: false, error: "invalid" });
    expect(await bad({ direction: "sideways" })).toEqual({ ok: false, error: "invalid" });
  });

  it("pays a payable in parts, books each part as an expense, and stops at what's left", async () => {
    const add = await as(clinicA, (tx) => addDebt(tx, actor("acc"), lab));
    if (!add.ok) throw new Error("setup");
    const pay = (amountFils: number, date = "2030-03-05") =>
      as(clinicA, (tx) => payDebt(tx, actor("acc"), { debtId: add.id, amountFils, date }, NOW));
    expect(await pay(150_000)).toEqual({ ok: false, error: "too_much" });
    expect(await pay(1000, "2030-03-11")).toEqual({ ok: false, error: "future_date" });
    const first = await pay(70_000);
    expect(first.ok).toBe(true);
    expect((await pay(50_000)).ok).toBe(true);
    expect(await pay(1)).toEqual({ ok: false, error: "too_much" });

    const month = await as(clinicA, (tx) => financeMonth(tx, actor("own"), "2030-03", NOW));
    expect(month.expensesFils).toBe(120_000);
    const spent = await owner.select().from(expenses).where(eq(expenses.clinicId, clinicA));
    expect(spent.every((e) => e.category === "lab" && e.note === "مختبر الأسنان")).toBe(true);

    const view = await as(clinicA, (tx) => listDebts(tx, actor("own"), NOW));
    expect(view.payable[0]).toMatchObject({ paidFils: 120_000, remainingFils: 0, overdue: false });
    expect(view.totals.payable.remainingFils).toBe(0);

    // Voiding a payment voids its expense and reopens that amount.
    if (!first.ok) throw new Error("setup");
    expect(await as(clinicA, (tx) => voidDebtPayment(tx, actor("own"), first.id, "خطأ"))).toEqual({
      ok: true,
    });
    expect(await as(clinicA, (tx) => voidDebtPayment(tx, actor("own"), first.id, "خطأ"))).toEqual({
      ok: false,
      error: "already_void",
    });
    const after = await as(clinicA, (tx) => financeMonth(tx, actor("own"), "2030-03", NOW));
    expect(after.expensesFils).toBe(50_000);
    const again = await as(clinicA, (tx) => listDebts(tx, actor("own"), NOW));
    // Due 1 March, 70 JD still open on 10 March: overdue.
    expect(again.payable[0]).toMatchObject({ remainingFils: 70_000, overdue: true });
    expect(again.totals.payable).toEqual({ remainingFils: 70_000, overdueFils: 70_000 });
  });

  it("tracks a receivable without touching income or expenses, and cancels with a reason", async () => {
    const before = await as(clinicA, (tx) => financeMonth(tx, actor("own"), "2030-03", NOW));
    const add = await as(clinicA, (tx) => addDebt(tx, actor("own"), { ...insurer, category: "rent" }));
    if (!add.ok) throw new Error("setup");
    expect(
      (
        await as(clinicA, (tx) =>
          payDebt(tx, actor("own"), { debtId: add.id, amountFils: 100_000, date: "2030-03-09" }, NOW),
        )
      ).ok,
    ).toBe(true);
    const after = await as(clinicA, (tx) => financeMonth(tx, actor("own"), "2030-03", NOW));
    expect(after.incomeFils).toBe(before.incomeFils);
    expect(after.expensesFils).toBe(before.expensesFils);
    const view = await as(clinicA, (tx) => listDebts(tx, actor("acc"), NOW));
    expect(view.receivable[0]).toMatchObject({ category: null, paidFils: 100_000, remainingFils: 200_000 });

    expect(await as(clinicA, (tx) => cancelDebt(tx, actor("own"), add.id, " "))).toEqual({
      ok: false,
      error: "reason_required",
    });
    expect(await as(clinicA, (tx) => cancelDebt(tx, actor("own"), add.id, "تسوية"))).toEqual({ ok: true });
    expect(
      await as(clinicA, (tx) =>
        payDebt(tx, actor("own"), { debtId: add.id, amountFils: 1, date: "2030-03-09" }, NOW),
      ),
    ).toEqual({ ok: false, error: "cancelled" });
    const done = await as(clinicA, (tx) => listDebts(tx, actor("own"), NOW));
    expect(done.receivable[0]).toMatchObject({ cancelled: true, remainingFils: 0 });
    expect(done.totals.receivable.remainingFils).toBe(0);
  });

  it("keeps the party and note out of the audit log, and each clinic's debts to itself", async () => {
    const log = await owner.select().from(auditLog).where(eq(auditLog.clinicId, clinicA));
    expect(log.map((l) => l.action)).toEqual(
      expect.arrayContaining(["debt.create", "debt.payment", "debt.payment_void", "debt.cancel"]),
    );
    const text = JSON.stringify(log);
    for (const secret of ["مختبر", "تيجان", "تأمين"]) expect(text).not.toContain(secret);
    const other = await as(clinicB, (tx) => listDebts(tx, actor("ownB"), NOW));
    expect(other.payable).toEqual([]);
    expect(other.receivable).toEqual([]);
    for (const k of ["rec", "doc"] as const)
      await expect(as(clinicA, (tx) => listDebts(tx, actor(k), NOW))).rejects.toBeInstanceOf(ForbiddenError);
  });
});
