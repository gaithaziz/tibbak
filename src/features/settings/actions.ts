"use server";

import { revalidatePath } from "next/cache";
import { withTenant } from "@/server/db";
import { getStaffContext } from "@/server/session";
import { workingHoursSchema, type WorkingHours } from "./hours";
import { serviceSchema, setActiveSchema, updateServiceSchema } from "./schemas";
import {
  createService,
  ForbiddenError,
  saveBranchHours,
  setServiceActive,
  updateService,
  type Actor,
} from "./service";

export type SettingsResult =
  | { ok: true }
  | { ok: false; error: "forbidden" | "signed_out" | "not_found" | "unknown" }
  | { ok: false; error: "validation"; fields: Record<string, string> };

function fieldsOf(issues: { path: PropertyKey[]; message: string }[]) {
  const out: Record<string, string> = {};
  for (const i of issues) out[String(i.path[0] ?? "form")] ??= i.message;
  return out;
}

async function run(fn: (a: Actor) => Promise<SettingsResult>): Promise<SettingsResult> {
  const ctx = await getStaffContext();
  if (ctx.kind !== "ok") return { ok: false, error: "signed_out" };
  const actor: Actor = {
    clinicId: ctx.clinic.id,
    userId: ctx.user.id,
    memberId: ctx.member.id,
    role: ctx.member.role,
  };
  try {
    return await fn(actor);
  } catch (error) {
    if (error instanceof ForbiddenError) return { ok: false, error: "forbidden" };
    console.error("settings action failed:", error instanceof Error ? error.name : "unknown");
    return { ok: false, error: "unknown" };
  }
}

export async function createServiceAction(input: unknown): Promise<SettingsResult> {
  return run(async (a) => {
    const parsed = serviceSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation", fields: fieldsOf(parsed.error.issues) };
    await withTenant(a.clinicId, (tx) => createService(tx, a, parsed.data));
    revalidatePath("/settings/services");
    return { ok: true };
  });
}

export async function updateServiceAction(input: unknown): Promise<SettingsResult> {
  return run(async (a) => {
    const parsed = updateServiceSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation", fields: fieldsOf(parsed.error.issues) };
    const { id, ...rest } = parsed.data;
    const found = await withTenant(a.clinicId, (tx) => updateService(tx, a, id, rest));
    revalidatePath("/settings/services");
    return found ? { ok: true } : { ok: false, error: "not_found" };
  });
}

export async function setServiceActiveAction(input: unknown): Promise<SettingsResult> {
  return run(async (a) => {
    const parsed = setActiveSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "not_found" };
    const found = await withTenant(a.clinicId, (tx) =>
      setServiceActive(tx, a, parsed.data.id, parsed.data.active),
    );
    revalidatePath("/settings/services");
    return found ? { ok: true } : { ok: false, error: "not_found" };
  });
}

export async function saveHoursAction(input: unknown): Promise<SettingsResult> {
  return run(async (a) => {
    const parsed = workingHoursSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "validation", fields: fieldsOf(parsed.error.issues) };
    const saved = await withTenant(a.clinicId, (tx) => saveBranchHours(tx, a, parsed.data as WorkingHours));
    revalidatePath("/settings/hours");
    return saved ? { ok: true } : { ok: false, error: "not_found" };
  });
}
