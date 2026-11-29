"use server";

import { z } from "zod";
import { withTenant } from "@/server/db";
import { getStaffContext } from "@/server/session";
import { createPatientSchema, fieldErrors, updatePatientSchema } from "./schemas";
import { createPatient, ForbiddenError, softDeletePatient, updatePatient, type Actor } from "./service";

type Existing = { id: string; nameAr: string; fileNo: number };

export type ActionResult =
  | { ok: true; id?: string }
  | { ok: false; error: "forbidden" | "signed_out" | "not_found" | "unknown" }
  | { ok: false; error: "validation"; fields: Record<string, string> }
  | { ok: false; error: "duplicate"; existing: Existing };

async function actor(): Promise<Actor | null> {
  const ctx = await getStaffContext();
  if (ctx.kind !== "ok") return null;
  return {
    clinicId: ctx.clinic.id,
    userId: ctx.user.id,
    memberId: ctx.member.id,
    role: ctx.member.role,
    discountLimitPct: ctx.member.discountLimitPct,
  };
}

async function run(fn: (a: Actor) => Promise<ActionResult>): Promise<ActionResult> {
  const a = await actor();
  if (!a) return { ok: false, error: "signed_out" };
  try {
    return await fn(a);
  } catch (error) {
    if (error instanceof ForbiddenError) return { ok: false, error: "forbidden" };
    // No patient data in logs: only the error type.
    console.error("patients action failed:", error instanceof Error ? error.name : "unknown");
    return { ok: false, error: "unknown" };
  }
}

export async function createPatientAction(input: unknown): Promise<ActionResult> {
  return run(async (a) => {
    const parsed = createPatientSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation", fields: fieldErrors(parsed.error) };
    const result = await withTenant(a.clinicId, (tx) => createPatient(tx, a, parsed.data));
    return result.ok ? { ok: true, id: result.id } : result;
  });
}

export async function updatePatientAction(input: unknown): Promise<ActionResult> {
  return run(async (a) => {
    const parsed = updatePatientSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation", fields: fieldErrors(parsed.error) };
    const { id, ...rest } = parsed.data;
    const result = await withTenant(a.clinicId, (tx) => updatePatient(tx, a, id, rest));
    return result.ok ? { ok: true, id } : result;
  });
}

export async function deletePatientAction(input: unknown): Promise<ActionResult> {
  return run(async (a) => {
    const id = z.uuid().safeParse(input);
    if (!id.success) return { ok: false, error: "not_found" };
    const done = await withTenant(a.clinicId, (tx) => softDeletePatient(tx, a, id.data));
    return done ? { ok: true } : { ok: false, error: "not_found" };
  });
}
