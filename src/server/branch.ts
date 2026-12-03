import { asc, isNull, sql } from "drizzle-orm";
import type { Tx } from "@/server/db";
import { branches } from "@/server/db/schema";

/** The cookie that remembers which branch a person is working in (phase 6). Validated on every use. */
export const BRANCH_COOKIE = "tebbdesk_branch";

/**
 * The branch this request works in: the one chosen in the branch switcher (`app.branch_id`, set by `withTenant`
 * from the cookie) when it is a live branch of this clinic, otherwise the oldest live branch. With one branch (Basic)
 * it is always that branch.
 */
export async function currentBranch(tx: Tx) {
  const chosen = await tx
    .select()
    .from(branches)
    .where(
      sql`${branches.deletedAt} is null and ${branches.id} = nullif(current_setting('app.branch_id', true), '')::uuid`,
    )
    .limit(1);
  if (chosen[0]) return chosen[0];
  const [first] = await tx
    .select()
    .from(branches)
    .where(isNull(branches.deletedAt))
    .orderBy(asc(branches.createdAt))
    .limit(1);
  return first ?? null;
}

/** Older name, kept so existing callers read naturally: the branch in use, not always the first one. */
export const mainBranch = currentBranch;

/** The clinic's live branches, oldest first. */
export function liveBranches(tx: Tx) {
  return tx.select().from(branches).where(isNull(branches.deletedAt)).orderBy(asc(branches.createdAt));
}
