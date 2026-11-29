"use server";

import { z } from "zod";
import { runStaff } from "@/server/action";
import { withTenant } from "@/server/db";
import { addFinding, KINDS } from "./service";

export async function addFindingAction(input: unknown) {
  const p = z
    .object({
      patientId: z.uuid(),
      region: z.string().min(1).max(40),
      kind: z.enum(KINDS as [string, ...string[]]),
      status: z.enum(["active", "resolved"]),
      note: z.string().nullish(),
    })
    .safeParse(input);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  return runStaff("body", (a) =>
    withTenant(a.clinicId, (tx) => addFinding(tx, a, p.data as Parameters<typeof addFinding>[2])),
  );
}
