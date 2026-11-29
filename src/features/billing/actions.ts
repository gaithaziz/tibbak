"use server";

import { z } from "zod";
import { withTenant } from "@/server/db";
import { getStaffContext } from "@/server/session";
import { parseMoneyToFils } from "@/lib/format";
import { dateKeyOf } from "@/lib/tz";
import { closeCashBox, collectPayment, ForbiddenError, getCollection, type Actor } from "./service";

type Failure = { ok: false; error: "forbidden" | "signed_out" | "invalid" | "unknown" };

async function run<T>(fn: (a: Actor) => Promise<T>): Promise<T | Failure> {
  const ctx = await getStaffContext();
  if (ctx.kind !== "ok") return { ok: false, error: "signed_out" };
  const a: Actor = {
    clinicId: ctx.clinic.id,
    userId: ctx.user.id,
    memberId: ctx.member.id,
    role: ctx.member.role,
    discountLimitPct: ctx.member.discountLimitPct,
  };
  try {
    return await fn(a);
  } catch (error) {
    if (error instanceof ForbiddenError) return { ok: false, error: "forbidden" };
    console.error("billing action failed:", error instanceof Error ? error.name : "unknown");
    return { ok: false, error: "unknown" };
  }
}

export async function getCollectionAction(patientId: unknown) {
  const id = z.uuid().safeParse(patientId);
  if (!id.success) return { ok: false as const, error: "invalid" as const };
  return run(async (a) => {
    const data = await withTenant(a.clinicId, (tx) => getCollection(tx, a, id.data));
    return data ? { ok: true as const, data } : { ok: false as const, error: "invalid" as const };
  });
}

const collectInput = z.object({
  patientId: z.uuid(),
  includePrevious: z.boolean(),
  discountPct: z.number().int().min(0).max(100),
  discountReason: z.string().trim().max(200).nullish(),
  method: z.enum(["cash", "card", "cliq", "insurance"]),
  /** JD typed by staff, e.g. "31.5" or "٣١٫٥". */
  amount: z.string().transform((v, ctx) => {
    const fils = parseMoneyToFils(v);
    if (fils === null) ctx.addIssue({ code: "custom", message: "invalid_amount" });
    return fils ?? 0;
  }),
});

export async function collectPaymentAction(input: unknown) {
  const parsed = collectInput.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "invalid_amount" as const };
  const { amount, ...rest } = parsed.data;
  return run((a) =>
    withTenant(a.clinicId, (tx) =>
      collectPayment(tx, a, { ...rest, amountFils: amount }, dateKeyOf(new Date())),
    ),
  );
}

export async function closeCashBoxAction(counted: unknown) {
  const parsed = z.string().safeParse(counted);
  const fils = parsed.success ? parseMoneyToFils(parsed.data) : null;
  if (fils === null) return { ok: false as const, error: "invalid_amount" as const };
  return run((a) => withTenant(a.clinicId, (tx) => closeCashBox(tx, a, dateKeyOf(new Date()), fils)));
}
