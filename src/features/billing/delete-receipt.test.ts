import { migrate } from "drizzle-orm/postgres-js/migrator";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, runAsTenant, type Db } from "@/server/db";
import {
  appointments,
  auditLog,
  branches,
  clinics,
  invoices,
  members,
  packages,
  patients,
  payments,
  services,
  users,
} from "@/server/db/schema";
import { uuidv7 } from "@/server/db/uuid";
import type { RoleKey } from "@/server/permissions/matrix";
import { exportMonthCsv } from "@/features/finance/service";
import { dateKeyOf } from "@/lib/tz";
import {
  addVisitToInvoice,
  closeCashBox,
  collectPayment,
  deleteReceipt,
  ForbiddenError,
  getCashBox,
  getReceipt,
  patientAccount,
  patientBalance,
  type Actor,
} from "./service";

const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DATABASE_URL_MIGRATOR;
const PRICE = 35_000;

describe.skipIf(!appUrl || !ownerUrl)("deleting a receipt (real Postgres)", () => {
  let owner: Db;
  let app: Db;
  const clinicA = uuidv7();
  const clinicB = uuidv7();
  const ids = { rec: uuidv7(), doc: uuidv7(), acc: uuidv7(), own: uuidv7() };
  const userIds = Object.fromEntries(Object.keys(ids).map((k) => [k, uuidv7()])) as Record<
    keyof typeof ids,
    string
  >;
  const serviceId = uuidv7();
  let branchId = "";
  const as = <T>(clinicId: string, fn: Parameters<typeof runAsTenant<T>>[2]) =>
    runAsTenant(app, clinicId, fn);
  const actor = (k: keyof typeof ids, role: RoleKey, clinicId = clinicA): Actor => ({
    clinicId,
    userId: userIds[k],
    memberId: ids[k],
    role,
  });
  const rec = actor("rec", "receptionist");
  const acc = actor("acc", "accountant");
  const own = actor("own", "owner");
  const stranger = actor("own", "owner", clinicB);

  let seq = 0;
  let fileNo = 0;
  let dayNo = 0;
  /** A fresh patient with a billed visit, and a day of its own (a cash box is one per day). */
  async function setup() {
    fileNo++;
    const patientId = uuidv7();
    await owner.insert(patients).values({
      id: patientId,
      clinicId: clinicA,
      fileNo,
      nameAr: `مريض ${fileNo}`,
      phone: `+9627910${String(fileNo).padStart(4, "0")}`,
      phoneKey: `7910${String(fileNo).padStart(4, "0")}`,
    });
    const [appt] = await owner
      .insert(appointments)
      .values({
        clinicId: clinicA,
        branchId,
        patientId,
        practitionerId: ids.doc,
        serviceId,
        startsAt: new Date(Date.UTC(2031, 0, 1, 6) + seq * 3_600_000),
        endsAt: new Date(Date.UTC(2031, 0, 1, 6, 30) + seq++ * 3_600_000),
        status: "completed",
      })
      .returning();
    await as(clinicA, (tx) => addVisitToInvoice(tx, rec, { appointmentId: appt.id, patientId, serviceId }));
    const day = `2030-02-${String(++dayNo).padStart(2, "0")}`;
    return { patientId, day };
  }
  const pay = (patientId: string, amountFils: number, day: string) =>
    as(clinicA, async (tx) => {
      const res = await collectPayment(
        tx,
        rec,
        { patientId, includePrevious: true, discountFils: 0, method: "cash", amountFils },
        day,
      );
      if (!res.ok || !res.receiptPaymentId) throw new Error("collect failed");
      return res.receiptPaymentId;
    });
  const del = (a: Actor, paymentId: string, mode: "reopen" | "with_bill", reason = "خطأ في الإدخال") =>
    as(a.clinicId, (tx) => deleteReceipt(tx, a, paymentId, mode, reason));
  const invoiceOf = async (patientId: string) =>
    (await owner.select().from(invoices).where(eq(invoices.patientId, patientId)))[0];

  beforeAll(async () => {
    owner = createDb(ownerUrl!, { max: 1 });
    app = createDb(appUrl!, { max: 2 });
    await migrate(owner, { migrationsFolder: "./drizzle" });
    await owner.insert(clinics).values([
      { id: clinicA, slug: `dr-${clinicA.slice(-8)}`, nameAr: "عيادة أ" },
      { id: clinicB, slug: `ds-${clinicB.slice(-8)}`, nameAr: "عيادة ب" },
    ]);
    [{ id: branchId }] = await owner
      .insert(branches)
      .values({ clinicId: clinicA, name: "الفرع" })
      .returning({ id: branches.id });
    await owner
      .insert(users)
      .values(Object.entries(userIds).map(([k, id]) => ({ id, name: k, email: `${id}@test.test` })));
    const roles: Record<keyof typeof ids, RoleKey> = {
      rec: "receptionist",
      doc: "doctor",
      acc: "accountant",
      own: "owner",
    };
    await owner.insert(members).values(
      (Object.keys(ids) as (keyof typeof ids)[]).map((k) => ({
        id: ids[k],
        clinicId: clinicA,
        userId: userIds[k],
        role: roles[k],
        isPractitioner: k === "doc",
        status: "active" as const,
      })),
    );
    await owner
      .insert(services)
      .values({ id: serviceId, clinicId: clinicA, nameAr: "حشوة", durationMin: 30, priceFils: PRICE });
  });

  afterAll(async () => {
    if (!owner) return;
    const c = sql`clinic_id in (${clinicA}, ${clinicB})`;
    await owner.delete(auditLog).where(c);
    for (const t of ["payments", "packages", "cash_boxes", "invoice_items", "invoices", "appointments"])
      await owner.execute(sql`delete from ${sql.identifier(t)} where clinic_id in (${clinicA}, ${clinicB})`);
    await owner.delete(services).where(c);
    await owner.delete(patients).where(c);
    await owner.delete(members).where(c);
    await owner.delete(branches).where(c);
    await owner.delete(users).where(sql`id in ${Object.values(userIds)}`);
    await owner.delete(clinics).where(sql`id in (${clinicA}, ${clinicB})`);
    await owner.$client.end();
    await app.$client.end();
  });

  it("only someone with payments.delete may delete, and a reason is required", async () => {
    const { patientId, day } = await setup();
    const receipt = await pay(patientId, PRICE, day);
    await expect(del(rec, receipt, "reopen")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(del(acc, receipt, "reopen")).rejects.toBeInstanceOf(ForbiddenError);
    expect(await del(own, receipt, "reopen", "   ")).toEqual({ ok: false, error: "reason_required" });
    const [row] = await owner.select().from(payments).where(eq(payments.id, receipt));
    expect(row.deletedAt).toBeNull();
  });

  it("reopen: the receipt disappears everywhere and the patient owes the money again", async () => {
    const { patientId, day } = await setup();
    const receipt = await pay(patientId, PRICE, day);
    expect((await invoiceOf(patientId)).status).toBe("paid");
    expect(await as(clinicA, (tx) => getCashBox(tx, own, day))).toMatchObject({ collectedFils: PRICE });

    expect(await del(own, receipt, "reopen")).toEqual({ ok: true, amountFils: PRICE, patientId });

    const inv = await invoiceOf(patientId);
    expect(inv).toMatchObject({ status: "issued", paidFils: 0 });
    expect(await as(clinicA, (tx) => patientBalance(tx, patientId))).toBe(PRICE);
    expect(await as(clinicA, (tx) => getReceipt(tx, own, receipt))).toBeNull();
    const account = await as(clinicA, (tx) => patientAccount(tx, own, patientId));
    expect(account).toMatchObject({ paidFils: 0, owedFils: PRICE, canDelete: true });
    expect(account.collections).toHaveLength(0);
    expect(await as(clinicA, (tx) => getCashBox(tx, own, day))).toMatchObject({
      collectedFils: 0,
      expectedCashFils: 0,
    });
    // The row stays, hidden, with who and why; the audit entry carries no patient data.
    const [row] = await owner.select().from(payments).where(eq(payments.id, receipt));
    expect(row).toMatchObject({ deleteReason: "خطأ في الإدخال", deletedBy: ids.own });
    expect(row.deletedAt).not.toBeNull();
    const [log] = await owner
      .select()
      .from(auditLog)
      .where(sql`action = 'payment.delete' and entity_id = ${receipt}`);
    expect(log.reason).toContain("reopen");
    expect(log.reason).toContain(String(PRICE));
    // Collected again: the patient is billed once more and a new receipt exists.
    const again = await pay(patientId, PRICE, day);
    expect(again).not.toBe(receipt);
    expect((await invoiceOf(patientId)).status).toBe("paid");
  });

  it("a deleted receipt drops out of the finance month and its CSV", async () => {
    const { patientId, day } = await setup();
    const receipt = await pay(patientId, PRICE, day);
    const month = dateKeyOf(new Date()).slice(0, 7);
    const lines = async () =>
      (await as(clinicA, (tx) => exportMonthCsv(tx, own, month))).trim().split("\n").length;
    const before = await lines();
    await del(own, receipt, "reopen");
    expect(await lines()).toBe(before - 1);
  });

  it("with_bill: the bill goes too, the patient owes nothing and no money is left in the books", async () => {
    const { patientId, day } = await setup();
    const receipt = await pay(patientId, PRICE, day);
    expect((await as(clinicA, (tx) => patientAccount(tx, own, patientId))).collections[0]).toMatchObject({
      canDeleteWithBill: true,
    });
    expect(await del(own, receipt, "with_bill")).toMatchObject({ ok: true });
    expect(await invoiceOf(patientId)).toMatchObject({ status: "void", paidFils: 0 });
    expect(await as(clinicA, (tx) => patientBalance(tx, patientId))).toBe(0);
    expect(await as(clinicA, (tx) => getCashBox(tx, own, day))).toMatchObject({ collectedFils: 0 });
    const [log] = await owner
      .select()
      .from(auditLog)
      .where(sql`action = 'invoice.void' and patient_id = ${patientId}`);
    expect(log.reason).toContain("with its receipt");
  });

  it("with_bill is refused when the bill has other money; reopen still works and keeps the rest", async () => {
    const { patientId, day } = await setup();
    const first = await pay(patientId, 10_000, day);
    await pay(patientId, 25_000, day);
    const account = await as(clinicA, (tx) => patientAccount(tx, own, patientId));
    expect(account.collections.every((c) => !c.canDeleteWithBill)).toBe(true);
    expect(await del(own, first, "with_bill")).toEqual({ ok: false, error: "bill_has_other_payments" });
    expect(await invoiceOf(patientId)).toMatchObject({ status: "paid", paidFils: PRICE });
    expect(await del(own, first, "reopen")).toMatchObject({ ok: true });
    expect(await invoiceOf(patientId)).toMatchObject({ status: "partially_paid", paidFils: 25_000 });
    expect(await as(clinicA, (tx) => patientBalance(tx, patientId))).toBe(10_000);
  });

  it("a package sold on the bill: an unused one is cancelled with it, a used one blocks with_bill", async () => {
    const unused = await setup();
    const receipt1 = await pay(unused.patientId, PRICE, unused.day);
    const inv1 = await invoiceOf(unused.patientId);
    const [pkg1] = await owner
      .insert(packages)
      .values({
        clinicId: clinicA,
        patientId: unused.patientId,
        serviceId,
        sessionsTotal: 5,
        priceFils: PRICE,
        invoiceId: inv1.id,
      })
      .returning();
    expect(await del(own, receipt1, "with_bill")).toMatchObject({ ok: true });
    const [after] = await owner.select().from(packages).where(eq(packages.id, pkg1.id));
    expect(after.cancelledAt).not.toBeNull();

    const used = await setup();
    const receipt2 = await pay(used.patientId, PRICE, used.day);
    const inv2 = await invoiceOf(used.patientId);
    await owner.insert(packages).values({
      clinicId: clinicA,
      patientId: used.patientId,
      serviceId,
      sessionsTotal: 5,
      sessionsUsed: 1,
      priceFils: PRICE,
      invoiceId: inv2.id,
    });
    expect(await del(own, receipt2, "with_bill")).toEqual({ ok: false, error: "package_used" });
    expect(await del(own, receipt2, "reopen")).toMatchObject({ ok: true });
    expect((await invoiceOf(used.patientId)).status).toBe("issued");
  });

  it("a day already closed stays closed and shows the deleted money as a difference", async () => {
    const { patientId, day } = await setup();
    const receipt = await pay(patientId, PRICE, day);
    await as(clinicA, (tx) => closeCashBox(tx, own, day, PRICE));
    expect(await as(clinicA, (tx) => getCashBox(tx, own, day))).toMatchObject({
      closed: true,
      differenceFils: 0,
    });
    expect(await del(own, receipt, "reopen")).toMatchObject({ ok: true });
    expect(await as(clinicA, (tx) => getCashBox(tx, own, day))).toMatchObject({
      closed: true,
      expectedCashFils: 0,
      countedCashFils: PRICE,
      differenceFils: PRICE,
    });
    const [log] = await owner
      .select()
      .from(auditLog)
      .where(sql`action = 'payment.delete' and entity_id = ${receipt}`);
    expect(log.reason).toContain("cash box already closed");
  });

  it("deleting twice, or another clinic's receipt, finds nothing", async () => {
    const { patientId, day } = await setup();
    const receipt = await pay(patientId, PRICE, day);
    expect(await del(stranger, receipt, "reopen")).toEqual({ ok: false, error: "not_found" });
    expect(await del(own, receipt, "reopen")).toMatchObject({ ok: true });
    expect(await del(own, receipt, "reopen")).toEqual({ ok: false, error: "not_found" });
    expect(await invoiceOf(patientId)).toMatchObject({ status: "issued", paidFils: 0 });
  });
});
