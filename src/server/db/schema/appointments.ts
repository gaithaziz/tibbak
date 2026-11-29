import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { deletedAt, id, tenantIsolation, timestamps } from "./_helpers";
import { branches, clinics, members, patients } from "./clinics";
import { services } from "./services";

/** docs/DOMAIN.md › State machines › Appointment */
export type AppointmentStatus =
  "booked" | "confirmed" | "arrived" | "in_session" | "completed" | "cancelled" | "no_show";
export type AppointmentSource = "staff" | "online" | "walk_in";

export const appointments = pgTable(
  "appointments",
  {
    id: id(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id),
    /** The practitioner's membership (members.id), not their login. */
    practitionerId: uuid("practitioner_id")
      .notNull()
      .references(() => members.id),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id),
    room: text("room"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    status: text("status").$type<AppointmentStatus>().notNull().default("booked"),
    source: text("source").$type<AppointmentSource>().notNull().default("staff"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    arrivedAt: timestamp("arrived_at", { withTimezone: true }),
    startedAt: timestamp("started_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    note: text("note"),
    /** The staff ticked "send a WhatsApp reminder". Stored only until reminders exist (T7). */
    reminderOptIn: boolean("reminder_opt_in").notNull().default(true),
    createdBy: uuid("created_by"),
    ...timestamps,
    deletedAt: deletedAt(),
  },
  (t) => [
    index("appointments_clinic_start_idx").on(t.clinicId, t.startsAt),
    index("appointments_practitioner_start_idx").on(t.clinicId, t.practitionerId, t.startsAt),
    index("appointments_patient_idx").on(t.clinicId, t.patientId),
    check("appointments_time_order", sql`${t.endsAt} > ${t.startsAt}`),
    tenantIsolation(),
  ],
);
