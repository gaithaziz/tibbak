import { index, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { appointments } from "./appointments";
import { id, platformRead, tenantIsolation, timestamps } from "./_helpers";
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
    // Counts only for the super-admin reports (grants migration): no text, phone or patient.
    platformRead("messages_platform_count"),
  ],
);

/**
 * A clinic's WhatsApp Business connection (Phase 2, docs/ARCHITECTURE.md › WhatsApp). It lives in its own table with its
 * own row-level security, not in `clinics.settings`, because every app query can read every clinic's `clinics` row
 * (that is how a clinic is found from its host name). The access token is stored encrypted (`src/server/secrets.ts`);
 * the plain token is never written to the database, logs or exports.
 */
export const whatsappConnections = pgTable(
  "whatsapp_connections",
  {
    id: id(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id),
    wabaId: text("waba_id").notNull(),
    phoneNumberId: text("phone_number_id").notNull(),
    /** AES-256-GCM ciphertext (`v1.<iv>.<tag>.<data>`, base64url), key from WHATSAPP_TOKEN_KEY. */
    tokenEncrypted: text("token_encrypted").notNull(),
    status: text("status").$type<"connected" | "revoked" | "error">().notNull().default("connected"),
    ...timestamps,
  },
  (t) => [unique("whatsapp_connections_clinic_uq").on(t.clinicId), tenantIsolation()],
);
