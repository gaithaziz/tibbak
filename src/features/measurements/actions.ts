"use server";

import { z } from "zod";
import { runStaff } from "@/server/action";
import { withTenant } from "@/server/db";
import { addMeasurement } from "./service";

export async function addMeasurementAction(input: unknown) {
  const p = z
    .object({
      patientId: z.uuid(),
      key: z.string().min(1).max(40),
      value: z.number().finite(),
      measuredOn: z.string().optional(),
    })
    .safeParse(input);
  if (!p.success) return { ok: false as const, error: "out_of_range" as const };
  return runStaff("measurements", (a) => withTenant(a.clinicId, (tx) => addMeasurement(tx, a, p.data)));
}
