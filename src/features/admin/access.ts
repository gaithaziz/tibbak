import { eq } from "drizzle-orm";
import type { Db } from "@/server/db";
import { auditLog, platformAdmins } from "@/server/db/schema";

/** Is this login a platform admin? Runs as platform_admin; app_user can't read the table at all. */
export async function isPlatformAdmin(database: Db, userId: string): Promise<boolean> {
  const [row] = await database
    .select({ userId: platformAdmins.userId })
    .from(platformAdmins)
    .where(eq(platformAdmins.userId, userId))
    .limit(1);
  return Boolean(row);
}

/** A platform event in the audit log. `clinicId` is the clinic acted on, or null for platform-wide events. */
export async function adminAudit(
  database: Db,
  event: {
    actorUserId: string;
    action: string;
    entity: string;
    entityId?: string;
    clinicId?: string | null;
    reason?: string;
  },
): Promise<void> {
  await database.insert(auditLog).values({
    clinicId: event.clinicId ?? null,
    actorUserId: event.actorUserId,
    actorRole: "platform_admin",
    action: event.action,
    entity: event.entity,
    entityId: event.entityId,
    reason: event.reason,
  });
}
