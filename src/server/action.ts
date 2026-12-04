import { supportScope } from "@/server/audit";
import { ForbiddenError } from "@/server/permissions/errors";
import type { RoleKey } from "@/server/permissions/matrix";
import { captureError } from "@/server/monitoring";
import { getStaffContext } from "@/server/session";

/** Who is acting, for service functions. Built once per server action from the staff context. */
export type StaffActor = {
  clinicId: string;
  userId: string;
  memberId: string;
  role: RoleKey;
  discountLimitPct: number | null;
};

export type ActionFailure = { ok: false; error: "forbidden" | "signed_out" | "read_only" | "unknown" };

/**
 * The common shell of every staff server action: signed in? member of this clinic? Writes are refused
 * while the clinic is read-only (docs/DOMAIN.md › Clinic lifecycle: everyone can view and export,
 * nobody can create or edit). Permission checks themselves stay in the services (`can()`).
 * Only the error type is logged, never data.
 */
export async function runStaff<T>(
  name: string,
  fn: (actor: StaffActor) => Promise<T>,
  options: { write?: boolean; noSupport?: boolean } = {},
): Promise<T | ActionFailure> {
  const ctx = await getStaffContext();
  if (ctx.kind !== "ok") return { ok: false, error: "signed_out" };
  // A view support grant is read-only; an edit grant has the owner's rights (docs/ARCHITECTURE.md › Security).
  const supportReadOnly = ctx.support?.mode === "view";
  if ((options.write ?? true) && (ctx.clinic.status === "read_only" || supportReadOnly)) {
    return { ok: false, error: "read_only" };
  }
  // Data that leaves the clinic (exports) is never available to a platform support session, in either mode.
  if (options.noSupport && ctx.support) return { ok: false, error: "read_only" };
  const actor: StaffActor = {
    clinicId: ctx.clinic.id,
    userId: ctx.user.id,
    memberId: ctx.member.id,
    role: ctx.member.role,
    discountLimitPct: ctx.member.discountLimitPct,
  };
  try {
    // Under support, every audit row this action writes is marked as TebbDesk support.
    return ctx.support ? await supportScope.run({ support: true }, () => fn(actor)) : await fn(actor);
  } catch (error) {
    if (error instanceof ForbiddenError) return { ok: false, error: "forbidden" };
    console.error(`${name} action failed:`, error instanceof Error ? error.name : "unknown");
    captureError(error, `action:${name}`);
    return { ok: false, error: "unknown" };
  }
}
