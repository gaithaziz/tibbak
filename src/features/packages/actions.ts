"use server";

import { z } from "zod";
import { parseMoneyToFils } from "@/lib/format";
import { runStaff } from "@/server/action";
import { withTenant } from "@/server/db";
import { sellPackage } from "./service";

const input = z.object({
  patientId: z.uuid(),
  serviceId: z.uuid(),
  sessions: z.number().int().min(1).max(100),
  /** JD typed by staff, e.g. "150" or "١٥٠". */
  price: z.string().transform((v, ctx) => {
    const fils = parseMoneyToFils(v);
    if (fils === null) ctx.addIssue({ code: "custom", message: "invalid" });
    return fils ?? 0;
  }),
  validDays: z.number().int().min(1).max(1000).nullable(),
});

export async function sellPackageAction(raw: unknown) {
  const p = input.safeParse(raw);
  if (!p.success) return { ok: false as const, error: "invalid" as const };
  const { price, ...rest } = p.data;
  return runStaff("packages", (a) =>
    withTenant(a.clinicId, (tx) => sellPackage(tx, a, { ...rest, priceFils: price })),
  );
}
