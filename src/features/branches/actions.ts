"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { normalizePhone } from "@/lib/format";
import { runStaff } from "@/server/action";
import { BRANCH_COOKIE } from "@/server/branch";
import { withTenant } from "@/server/db";
import { archiveBranch, branchChoices, createBranch, updateBranch } from "./service";

const input = z.object({
  name: z.string().trim().min(1).max(80),
  address: z.string().trim().max(200).nullish(),
  mapUrl: z.url().max(500).nullish().or(z.literal("")),
  phone: z.string().trim().max(30).nullish(),
});

function clean(v: z.infer<typeof input>) {
  const phone = v.phone ? normalizePhone(v.phone) : null;
  return {
    name: v.name,
    address: v.address || null,
    mapUrl: v.mapUrl || null,
    phone,
    phoneInvalid: Boolean(v.phone) && !phone,
  };
}

export async function createBranchAction(raw: unknown) {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  const { phoneInvalid, ...data } = clean(parsed.data);
  if (phoneInvalid) return { ok: false as const, error: "phone_invalid" as const };
  return runStaff("branches", async (a) => {
    const res = await withTenant(a.clinicId, (tx) => createBranch(tx, a, data));
    revalidatePath("/settings/branches");
    return res;
  });
}

export async function updateBranchAction(raw: unknown) {
  const parsed = input.extend({ id: z.uuid() }).safeParse(raw);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  const { phoneInvalid, ...data } = clean(parsed.data);
  if (phoneInvalid) return { ok: false as const, error: "phone_invalid" as const };
  return runStaff("branches", async (a) => {
    const res = await withTenant(a.clinicId, (tx) => updateBranch(tx, a, parsed.data.id, data));
    revalidatePath("/settings/branches");
    return res;
  });
}

export async function archiveBranchAction(id: unknown) {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  return runStaff("branches", async (a) => {
    const res = await withTenant(a.clinicId, (tx) => archiveBranch(tx, a, parsed.data));
    revalidatePath("/settings/branches");
    return res;
  });
}

/** The branch switcher: remember the chosen branch in this browser (only a live branch of this clinic). */
export async function chooseBranchAction(id: unknown) {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  return runStaff(
    "branches",
    async (a) => {
      const choices = await withTenant(a.clinicId, (tx) => branchChoices(tx));
      if (!choices.some((b) => b.id === parsed.data))
        return { ok: false as const, error: "not_found" as const };
      (await cookies()).set(BRANCH_COOKIE, parsed.data, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24 * 365,
      });
      revalidatePath("/", "layout");
      return { ok: true as const };
    },
    { write: false },
  );
}
