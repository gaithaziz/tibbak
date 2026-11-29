import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { appointments } from "./appointments";
import { deletedAt, id, tenantIsolation, timestamps } from "./_helpers";
import { branches, clinics, members, patients } from "./clinics";
import { services } from "./services";

/** docs/DOMAIN.md › Invoice. Money is integer fils everywhere. */
export type InvoiceStatus = "draft" | "issued" | "partially_paid" | "paid" | "void";
export type PaymentMethod = "cash" | "card" | "cliq" | "insurance" | "bank";

export const invoices = pgTable(
  "invoices",
  {
    id: id(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id),
    /** Per-clinic sequence. */
    number: integer("number").notNull(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id),
    status: text("status").$type<InvoiceStatus>().notNull().default("issued"),
    subtotalFils: bigint("subtotal_fils", { mode: "number" }).notNull().default(0),
    discountFils: bigint("discount_fils", { mode: "number" }).notNull().default(0),
    totalFils: bigint("total_fils", { mode: "number" }).notNull().default(0),
    paidFils: bigint("paid_fils", { mode: "number" }).notNull().default(0),
    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid("created_by"),
    ...timestamps,
    deletedAt: deletedAt(),
  },
  (t) => [
    unique("invoices_clinic_number_uq").on(t.clinicId, t.number),
    index("invoices_clinic_patient_idx").on(t.clinicId, t.patientId),
    check(
      "invoices_amounts",
      sql`${t.subtotalFils} >= 0 and ${t.discountFils} >= 0 and ${t.paidFils} >= 0 and ${t.totalFils} = ${t.subtotalFils} - ${t.discountFils} and ${t.paidFils} <= ${t.totalFils}`,
    ),
    tenantIsolation(),
  ],
);

export const invoiceItems = pgTable(
  "invoice_items",
  {
    id: id(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id),
    serviceId: uuid("service_id").references(() => services.id),
    appointmentId: uuid("appointment_id").references(() => appointments.id),
    description: text("description").notNull(),
    qty: integer("qty").notNull().default(1),
    unitPriceFils: bigint("unit_price_fils", { mode: "number" }).notNull(),
    ...timestamps,
  },
  (t) => [
    index("invoice_items_invoice_idx").on(t.clinicId, t.invoiceId),
    // A visit is billed once.
    unique("invoice_items_appointment_uq").on(t.appointmentId),
    tenantIsolation(),
  ],
);

/** One per branch per day. Closing it (counted cash vs expected) is audited and happens once. */
export const cashBoxes = pgTable(
  "cash_boxes",
  {
    id: id(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    /** Local (Asia/Amman) calendar day. */
    date: date("date").notNull(),
    expectedCashFils: bigint("expected_cash_fils", { mode: "number" }),
    countedCashFils: bigint("counted_cash_fils", { mode: "number" }),
    closedBy: uuid("closed_by"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [unique("cash_boxes_branch_date_uq").on(t.clinicId, t.branchId, t.date), tenantIsolation()],
);

export const payments = pgTable(
  "payments",
  {
    id: id(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id),
    amountFils: bigint("amount_fils", { mode: "number" }).notNull(),
    method: text("method").$type<PaymentMethod>().notNull(),
    receivedBy: uuid("received_by")
      .notNull()
      .references(() => members.id),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    cashBoxId: uuid("cash_box_id")
      .notNull()
      .references(() => cashBoxes.id),
    ...timestamps,
  },
  (t) => [
    index("payments_clinic_box_idx").on(t.clinicId, t.cashBoxId),
    index("payments_clinic_invoice_idx").on(t.clinicId, t.invoiceId),
    check("payments_positive", sql`${t.amountFils} > 0`),
    tenantIsolation(),
  ],
);
