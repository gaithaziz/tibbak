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

/**
 * Appends to the audit log inside the caller's tenant transaction, so the event and the change
 * commit or roll back together. Never put patient details in here: IDs only.
 */
export async function audit(tx: Tx, event: AuditEvent): Promise<void> {
  await tx.insert(auditLog).values(event);
}
