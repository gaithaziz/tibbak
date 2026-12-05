"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runStaff } from "@/server/action";
import { withTenant } from "@/server/db";
import { BASE_ROLES, archiveRole, resetDefaultRole, saveDefaultRole, updateRole } from "./service";

const name = z.string().trim().min(1).max(60);
const nameEn = z.string().trim().max(60).nullish();
const run = <T>(fn: Parameters<typeof runStaff<T>>[1]) => runStaff("roles", fn);

/** This clinic's edit of a default role (doctor, reception, accountant, assistant). */
export async function saveDefaultRoleAction(input: unknown) {
  const parsed = z
    .object({ baseRole: z.enum(BASE_ROLES), grants: z.record(z.string(), z.unknown()) })
    .safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  return run(async (a) => {
    const res = await withTenant(a.clinicId, (tx) =>
      saveDefaultRole(tx, a, parsed.data.baseRole, parsed.data.grants),
    );
    revalidatePath("/settings/roles");
    return res;
  });
}

export async function resetDefaultRoleAction(baseRole: unknown) {
  const parsed = z.enum(BASE_ROLES).safeParse(baseRole);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  return run(async (a) => {
    const res = await withTenant(a.clinicId, (tx) => resetDefaultRole(tx, a, parsed.data));
    revalidatePath("/settings/roles");
    return res;
  });
}

export async function updateRoleAction(input: unknown) {
  const parsed = z
    .object({ id: z.uuid(), nameAr: name, nameEn, grants: z.record(z.string(), z.unknown()) })
    .safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  return run(async (a) => {
    const { id, ...rest } = parsed.data;
    const res = await withTenant(a.clinicId, (tx) =>
      updateRole(tx, a, id, { ...rest, nameEn: rest.nameEn || null }),
    );
    revalidatePath("/settings/roles");
    return res;
  });
}

export async function archiveRoleAction(id: unknown) {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  return run(async (a) => {
    const res = await withTenant(a.clinicId, (tx) => archiveRole(tx, a, parsed.data));
    revalidatePath("/settings/roles");
    return res;
  });
}
