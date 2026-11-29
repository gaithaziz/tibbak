"use server";

import { runStaff, type StaffActor } from "@/server/action";
import { withTenant } from "@/server/db";
import { dismissSetup, identitySchema, saveIdentity } from "./clinic";
import { LOGO_MAX_BYTES, removeLogo, saveLogo } from "./logo";

const run = <T>(fn: (a: StaffActor) => Promise<T>) => runStaff("clinic-settings", fn);

export async function saveIdentityAction(input: unknown) {
  const parsed = identitySchema.safeParse(input);
  if (!parsed.success) {
    const code = parsed.error.issues[0]?.message;
    return {
      ok: false as const,
      error: (["invalid_color", "invalid_url", "invalid_phone"].includes(code) ? code : "invalid") as string,
    };
  }
  return run(async (a) => {
    await withTenant(a.clinicId, (tx) => saveIdentity(tx, a, parsed.data));
    return { ok: true as const };
  });
}

export async function dismissSetupAction() {
  return run(async (a) => {
    await withTenant(a.clinicId, (tx) => dismissSetup(tx, a));
    return { ok: true as const };
  });
}

export async function uploadLogoAction(formData: FormData) {
  const file = formData.get("logo");
  if (!(file instanceof File)) return { ok: false as const, error: "bad_type" as const };
  if (file.size > LOGO_MAX_BYTES) return { ok: false as const, error: "too_large" as const };
  const bytes = new Uint8Array(await file.arrayBuffer());
  return run((a) => withTenant(a.clinicId, (tx) => saveLogo(tx, a, bytes)));
}

export async function removeLogoAction() {
  return run((a) => withTenant(a.clinicId, (tx) => removeLogo(tx, a)));
}
