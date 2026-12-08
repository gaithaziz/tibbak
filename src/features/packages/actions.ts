"use server";

import { z } from "zod";
import { parseMoneyToFils } from "@/lib/format";
import { runStaff } from "@/server/action";
import { withTenant } from "@/server/db";
import { MAX_PLAN_LINES, sellPlan } from "./service";

const money = z.string().transform((v, ctx) => {
  const fils = parseMoneyToFils(v);
  if (fils === null) ctx.addIssue({ code: "custom", message: "invalid" });
  return fils ?? 0;
});

const input = z.object({
  patientId: z.uuid(),
  title: z.string().trim().max(80).nullable(),
  billMode: z.enum(["upfront", "per_visit"]),
  validDays: z.number().int().min(1).max(1000).nullable(),
  lines: z
    .array(
      z.object({
        serviceId: z.uuid(),
        sessions: z.number().int().min(1).max(100),
        /** JD typed by staff, e.g. "150" or "١٥٠". */
        price: money,
      }),
    )
    .min(1)
    .max(MAX_PLAN_LINES),
});

export async function sellPlanAction(raw: unknown) {
  const p = input.safeParse(raw);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  const { lines, ...rest } = p.data;
  return runStaff("packages", (a) =>
    withTenant(a.clinicId, (tx) =>
      sellPlan(tx, a, {
        ...rest,
        lines: lines.map((l) => ({ serviceId: l.serviceId, sessions: l.sessions, priceFils: l.price })),
      }),
    ),
  );
}
