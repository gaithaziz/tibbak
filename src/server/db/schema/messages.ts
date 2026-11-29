import { index, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { appointments } from "./appointments";
import { id, tenantIsolation, timestamps } from "./_helpers";
import { clinics, members, patients } from "./clinics";

/** docs/DOMAIN.md › Reminder message. Manual mode: `pending_manual` until staff tap "send", then `sent_manual`. */
export type MessageStatus =
  "scheduled" | "sent" | "delivered" | "read" | "failed" | "pending_manual" | "sent_manual";
export type MessageChannel = "api" | "manual";

export const messages = pgTable(
  "messages",
  {
    id: id(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id),
    appointmentId: uuid("appointment_id").references(() => appointments.id),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id),
    /** Template key, e.g. `appointment_reminder_24h`. The text itself lives in messages/*.json. */
    templateKey: text("template_key").notNull(),
    channel: text("channel").$type<MessageChannel>().notNull().default("manual"),
    status: text("status").$type<MessageStatus>().notNull().default("pending_manual"),
    metaMessageId: text("meta_message_id"),
    error: text("error"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    sentBy: uuid("sent_by").references(() => members.id),
    ...timestamps,
  },
  (t) => [
    // One reminder per appointment and template: the daily job is safe to run twice.
    unique("messages_appointment_template_uq").on(t.appointmentId, t.templateKey),
    index("messages_clinic_status_idx").on(t.clinicId, t.status),
    tenantIsolation(),
  ],
);
