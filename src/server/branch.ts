import { asc, isNull } from "drizzle-orm";
import type { Tx } from "@/server/db";
import { branches } from "@/server/db/schema";

/** Basic plan has one branch; the oldest live branch is used until branch pickers exist. */
export async function mainBranch(tx: Tx) {
  const [branch] = await tx
    .select()
    .from(branches)
    .where(isNull(branches.deletedAt))
    .orderBy(asc(branches.createdAt))
    .limit(1);
  return branch ?? null;
}
