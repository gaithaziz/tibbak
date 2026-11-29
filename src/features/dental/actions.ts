"use server";

import { z } from "zod";
import { runStaff } from "@/server/action";
import { withTenant } from "@/server/db";
import { addChartEntry, CONDITIONS, STATUSES } from "./service";

export async function addChartEntryAction(input: unknown) {
  const p = z
    .object({
      patientId: z.uuid(),
      tooth: z.number().int(),
      surface: z.string().nullable(),
      condition: z.enum(CONDITIONS as [string, ...string[]]),
      status: z.enum(STATUSES as [string, ...string[]]),
    })
    .safeParse(input);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  return runStaff("dental", (a) =>
    withTenant(a.clinicId, (tx) => addChartEntry(tx, a, p.data as Parameters<typeof addChartEntry>[2])),
  );
}
