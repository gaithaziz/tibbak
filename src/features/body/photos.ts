import { and, asc, eq, isNull, isNotNull } from "drizzle-orm";
import { assertClinical, type Actor } from "@/features/clinical/service";
import type { Tx } from "@/server/db";
import { files } from "@/server/db/schema";

export type PhotoRow = { id: string; region: string | null; uploadedAt: Date };

/** Progress photos (confirmed uploads of kind "photo"), oldest first. Needs read access to the patient's record. */
export async function listPhotos(tx: Tx, a: Actor, patientId: string): Promise<PhotoRow[]> {
  await assertClinical(tx, a, patientId, "read");
  const rows = await tx
    .select({ id: files.id, region: files.region, uploadedAt: files.uploadedAt })
    .from(files)
    .where(
      and(
        eq(files.patientId, patientId),
        eq(files.kind, "photo"),
        isNull(files.deletedAt),
        isNotNull(files.uploadedAt),
      ),
    )
    .orderBy(asc(files.uploadedAt));
  return rows.map((r) => ({ id: r.id, region: r.region, uploadedAt: r.uploadedAt! }));
}
