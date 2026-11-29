import type { Plan } from "@/server/db/schema";

const GB = 1024 ** 3;

/** File storage included in each plan (docs/DOMAIN.md › Plans and limits). `null` = agreed per contract, not capped here. */
export function storageLimitBytes(plan: Plan): number | null {
  if (plan === "basic") return 25 * GB;
  if (plan === "pro") return 100 * GB;
  return null;
}

/** Would adding `addBytes` to `usedBytes` go over the plan's storage? */
export function exceedsQuota(plan: Plan, usedBytes: number, addBytes: number): boolean {
  const limit = storageLimitBytes(plan);
  return limit !== null && usedBytes + addBytes > limit;
}
