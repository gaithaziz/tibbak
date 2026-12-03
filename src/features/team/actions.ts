"use server";

import { z } from "zod";
import { routing } from "@/i18n/routing";
import { inviteEmail } from "@/features/auth/email-content";
import { clinicOrigin } from "@/lib/host";
import { sendEmail } from "@/server/email";
import { getEnv } from "@/server/env";
import { getCurrentClinic } from "@/server/tenant";
import { runStaff, type StaffActor } from "@/server/action";
import { withTenant } from "@/server/db";
import {
  ASSIGNABLE_ROLES,
  addMember,
  changeRole,
  inviteMember,
  resetPassword,
  setActive,
  setPractitioner,
} from "./service";

const run = <T>(fn: (a: StaffActor) => Promise<T>) => runStaff("team", fn);
const role = z.enum(ASSIGNABLE_ROLES);
const memberId = z.uuid();

export async function addMemberAction(input: unknown) {
  const parsed = z
    .object({
      name: z.string().trim().min(1).max(120),
      email: z.email().max(200),
      role,
      isPractitioner: z.boolean(),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  return run((a) => withTenant(a.clinicId, (tx) => addMember(tx, a, parsed.data)));
}

/** Adds a person and emails them a link to choose their own password (72 hours). */
export async function inviteMemberAction(input: unknown) {
  const parsed = z
    .object({
      name: z.string().trim().min(1).max(120),
      email: z.email().max(200),
      role,
      isPractitioner: z.boolean(),
      // The language of the page the owner is using: server actions can't read it from the route themselves.
      locale: z.enum(routing.locales),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  const { locale, ...member } = parsed.data;
  const res = await run((a) => withTenant(a.clinicId, (tx) => inviteMember(tx, a, member)));
  if (!res.ok) return res;
  // The account exists now; if the email can't be sent the owner is told, and the person can still use "Forgot password".
  let emailSent = true;
  try {
    const clinic = await getCurrentClinic();
    const link = `${clinicOrigin(clinic?.slug ?? "", getEnv().APP_BASE_DOMAIN)}${locale === "en" ? "/en" : ""}/set-password/${res.token}`;
    await sendEmail(
      await inviteEmail(locale, { to: res.email, name: res.name, clinicName: res.clinicName, link }),
    );
  } catch (error) {
    emailSent = false;
    console.error("invitation email failed:", error instanceof Error ? error.name : "unknown");
  }
  return { ok: true as const, email: res.email, emailSent };
}

export async function changeRoleAction(input: unknown) {
  const parsed = z
    .object({ memberId, role: z.union([role, z.templateLiteral(["custom:", z.uuid()])]) })
    .safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  return run((a) =>
    withTenant(a.clinicId, (tx) => changeRole(tx, a, parsed.data.memberId, parsed.data.role)),
  );
}

export async function setPractitionerAction(input: unknown) {
  const parsed = z.object({ memberId, value: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  return run((a) =>
    withTenant(a.clinicId, (tx) => setPractitioner(tx, a, parsed.data.memberId, parsed.data.value)),
  );
}

export async function setActiveAction(input: unknown) {
  const parsed = z.object({ memberId, active: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  return run((a) =>
    withTenant(a.clinicId, (tx) => setActive(tx, a, parsed.data.memberId, parsed.data.active)),
  );
}

export async function resetPasswordAction(id: unknown) {
  const parsed = memberId.safeParse(id);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  return run((a) => withTenant(a.clinicId, (tx) => resetPassword(tx, a, parsed.data)));
}
