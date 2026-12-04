import { AsyncLocalStorage } from "node:async_hooks";
import type { Tx } from "@/server/db";
import { auditLog } from "@/server/db/schema";

export type AuditEvent = {
  clinicId: string;
  actorUserId: string;
  actorRole: string;
  /** `entity.verb`, e.g. `patient.view` (docs/DOMAIN.md › Audit events). */
  action: string;
  entity: string;
  entityId?: string;
  patientId?: string;
  reason?: string;
};

/** The role written for anything a TebbDesk admin does inside a clinic under an edit support grant. */
export const SUPPORT_ACTOR_ROLE = "platform_support";

/**
 * Set by `runStaff` for the length of an action run under a support grant, so every audit row it writes says it was
 * TebbDesk support (the actor's permissions are the owner's, but the log must not pretend it was the owner).
 */
export const supportScope = new AsyncLocalStorage<{ support: true }>();

/**
 * Appends to the audit log inside the caller's tenant transaction, so the event and the change
 * commit or roll back together. Never put patient details in here: IDs only.
 */
export async function audit(tx: Tx, event: AuditEvent): Promise<void> {
  const actorRole = supportScope.getStore() ? SUPPORT_ACTOR_ROLE : event.actorRole;
  await tx.insert(auditLog).values({ ...event, actorRole });
}
