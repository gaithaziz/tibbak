"use server";

import { runStaff, type StaffActor } from "@/server/action";
import { withTenant } from "@/server/db";
import { dismissSetup, identitySchema, saveIdentity } from "./clinic";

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
