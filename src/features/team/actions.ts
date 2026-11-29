"use server";

import { z } from "zod";
import { runStaff, type StaffActor } from "@/server/action";
import { withTenant } from "@/server/db";
import {
  ASSIGNABLE_ROLES,
  addMember,
  changeRole,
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

export async function changeRoleAction(input: unknown) {
  const parsed = z.object({ memberId, role }).safeParse(input);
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
