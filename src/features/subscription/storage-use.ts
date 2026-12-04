import { sql } from "drizzle-orm";
import type { Tx } from "@/server/db";
import { files } from "@/server/db/schema";
import { UPLOAD_URL_TTL_S } from "@/server/storage";

/**
 * Which `files` rows take space in storage, for the plan's storage limit (docs/DOMAIN.md › Plans and limits):
 * - every uploaded file, **deleted ones included**: medical and financial files are only marked deleted and never
 *   removed from storage, so they keep using the clinic's space;
 * - an upload still in progress (row made, upload link still valid plus a margin), so two uploads at once can't both
 *   slip under the limit. An upload that was started and never finished stops counting after that, since nothing was
 *   stored.
 * Clinic logos (≤ 400 KB, replaced in place) and data exports (platform's, temporary) are not clinic files.
 */
export const PENDING_UPLOAD_COUNTS_S = UPLOAD_URL_TTL_S * 2;

export const storedFile = sql`(${files.uploadedAt} is not null or ${files.createdAt} > now() - make_interval(secs => ${sql.raw(String(PENDING_UPLOAD_COUNTS_S))}))`;

/** Bytes the current clinic's files take (run inside its tenant transaction; RLS scopes it). */
export async function storageUsedBytes(tx: Pick<Tx, "select">): Promise<number> {
  const [row] = await tx
    .select({ used: sql<string>`coalesce(sum(${files.sizeBytes}), 0)` })
    .from(files)
    .where(storedFile);
  return Number(row?.used ?? 0);
}
