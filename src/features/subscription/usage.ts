import { and, count, eq, isNull, sql } from "drizzle-orm";
import type { Tx } from "@/server/db";
import { branches, files, members, type Plan } from "@/server/db/schema";
import { branchLimit, practitionerLimit, storageLimitBytes } from "./catalog";
import { storedFile } from "./storage-use";

export type Usage = { used: number; limit: number | null };
export type PlanUsage = { practitioners: Usage; branches: Usage; storage: Usage };

type ClinicPlanFields = {
  id: string;
  plan: Plan;
  extraPractitioners: number;
  extraBranches: number;
  storageLimitGb: number | null;
};

/** What the clinic uses against each limit of its plan. Runs inside the clinic's tenant transaction. */
export async function planUsage(tx: Tx, clinic: ClinicPlanFields): Promise<PlanUsage> {
  const [[p], [b], [s]] = await Promise.all([
    tx
      .select({ n: count() })
      .from(members)
      .where(
        and(eq(members.clinicId, clinic.id), eq(members.status, "active"), eq(members.isPractitioner, true)),
      ),
    tx
      .select({ n: count() })
      .from(branches)
      .where(and(eq(branches.clinicId, clinic.id), isNull(branches.deletedAt))),
    tx
      .select({ n: sql<number>`coalesce(sum(${files.sizeBytes}), 0)` })
      .from(files)
      .where(and(eq(files.clinicId, clinic.id), storedFile)),
  ]);
  return {
    practitioners: {
      used: Number(p?.n ?? 0),
      limit: practitionerLimit(clinic.plan, clinic.extraPractitioners),
    },
    branches: { used: Number(b?.n ?? 0), limit: branchLimit(clinic.plan, clinic.extraBranches) },
    storage: { used: Number(s?.n ?? 0), limit: storageLimitBytes(clinic.plan, clinic.storageLimitGb) },
  };
}
