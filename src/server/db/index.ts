import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getEnv } from "@/server/env";
import * as schema from "./schema";
import { isUuid } from "./uuid";

export function createDb(url: string, options: { max?: number } = {}) {
  const client = postgres(url, { max: options.max ?? 10 });
  return drizzle(client, { schema });
}

export type Db = ReturnType<typeof createDb>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

let appDb: Db | undefined;

/** The app's connection (role `app_user`, subject to RLS). Lazily created so builds don't need a DB. */
export function db(): Db {
  appDb ??= createDb(getEnv().DATABASE_URL);
  return appDb;
}

/**
 * Runs `fn` in a transaction scoped to one clinic. Row-level security only shows and accepts rows
 * whose clinic_id matches. Every tenant query must go through this (or withTenant).
 */
export async function runAsTenant<T>(
  database: Db,
  clinicId: string,
  fn: (tx: Tx) => Promise<T>,
  options: { branchId?: string | null } = {},
): Promise<T> {
  if (!isUuid(clinicId)) throw new Error("runAsTenant: clinicId must be a UUID");
  return database.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.clinic_id', ${clinicId}, true)`);
    // The branch the person chose (phase 6). Only a preference: `currentBranch()` checks it is a live branch of this
    // clinic (RLS already limits the lookup to this clinic) and falls back to the first branch.
    if (options.branchId && isUuid(options.branchId))
      await tx.execute(sql`select set_config('app.branch_id', ${options.branchId}, true)`);
    return fn(tx);
  });
}

/** The branch chosen in this browser, from the branch cookie; null outside a request (jobs, tests) or when unset. */
async function chosenBranchId(): Promise<string | null> {
  try {
    const { cookies } = await import("next/headers");
    const value = (await cookies()).get("tebbdesk_branch")?.value ?? null;
    return value && isUuid(value) ? value : null;
  } catch {
    return null;
  }
}

export async function withTenant<T>(clinicId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return runAsTenant(db(), clinicId, fn, { branchId: await chosenBranchId() });
}
