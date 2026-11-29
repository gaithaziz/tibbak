import { sql } from "drizzle-orm";
import { index, pgPolicy, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { appUser, currentClinicId, id, platformAdmin } from "./_helpers";
import { clinics } from "./clinics";

/**
 * Append-only audit trail (docs/DOMAIN.md › Audit events).
 * app_user may insert and read its own clinic's rows; it has no UPDATE or DELETE grant (see migrations).
 */
export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    /** NULL for platform-level events (super-admin), written through the platform role. */
    clinicId: uuid("clinic_id").references(() => clinics.id),
    actorUserId: text("actor_user_id"),
    actorRole: text("actor_role"),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: uuid("entity_id"),
    patientId: uuid("patient_id"),
    /** Support access requires a reason. */
    reason: text("reason"),
    ip: text("ip"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("audit_clinic_at_idx").on(t.clinicId, t.at),
    index("audit_patient_idx").on(t.clinicId, t.patientId),
    pgPolicy("audit_insert_own", {
      as: "permissive",
      to: appUser,
      for: "insert",
      withCheck: sql`clinic_id = ${currentClinicId}`,
    }),
    pgPolicy("audit_read_own", {
      as: "permissive",
      to: appUser,
      for: "select",
      using: sql`clinic_id = ${currentClinicId}`,
    }),
    // The platform writes its own events (clinic_id NULL or the clinic it acted on) and reads the global log.
    pgPolicy("audit_platform_insert", {
      as: "permissive",
      to: platformAdmin,
      for: "insert",
      withCheck: sql`true`,
    }),
    pgPolicy("audit_platform_read", { as: "permissive", to: platformAdmin, for: "select", using: sql`true` }),
  ],
);
