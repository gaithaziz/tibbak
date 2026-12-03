import { storageLimitBytes } from "@/features/subscription/catalog";
import type { Plan } from "@/server/db/schema";

export { storageLimitBytes };

/** Would adding `addBytes` to `usedBytes` go over the clinic's storage (the plan's, or the platform's override)? */
export function exceedsQuota(
  plan: Plan,
  overrideGb: number | null,
  usedBytes: number,
  addBytes: number,
): boolean {
  const limit = storageLimitBytes(plan, overrideGb);
  return limit !== null && usedBytes + addBytes > limit;
}
