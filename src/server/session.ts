import { headers } from "next/headers";
import { getAuth } from "@/server/auth";
import { withTenant } from "@/server/db";
import { findActiveMember } from "@/server/members";
import { requiresTwoFactor } from "@/server/permissions/two-factor";
import { getCurrentClinic } from "@/server/tenant";

/** Clinic states in which staff may sign in (docs/DOMAIN.md › Clinic lifecycle). */
const OPEN_STATUSES = new Set(["trial", "active", "past_due", "read_only"]);

type StaffData = {
  clinic: NonNullable<Awaited<ReturnType<typeof getCurrentClinic>>>;
  member: NonNullable<Awaited<ReturnType<typeof findActiveMember>>>;
  user: { id: string; name: string; email: string; twoFactorEnabled: boolean };
};

export type StaffContext =
  | ({ kind: "ok" } & StaffData)
  /** Signed in and a member, but their role requires two-step login and it isn't set up yet. */
  | ({ kind: "needs_two_factor" } & StaffData)
  | { kind: "signed_out" }
  | { kind: "no_clinic" }
  | { kind: "clinic_closed" }
  | { kind: "not_member" };

/**
 * Who is using this clinic right now. Runtime API (reads cookies and Host): call it inside <Suspense>.
 * Every staff page and server action starts here and continues only on `kind: "ok"`, then checks `can()`.
 */
export async function getStaffContext(): Promise<StaffContext> {
  const clinic = await getCurrentClinic();
  if (!clinic) return { kind: "no_clinic" };

  const session = await getAuth().api.getSession({ headers: await headers() });
  if (!session) return { kind: "signed_out" };

  if (!OPEN_STATUSES.has(clinic.status)) return { kind: "clinic_closed" };

  const member = await withTenant(clinic.id, (tx) => findActiveMember(tx, session.user.id));
  if (!member) return { kind: "not_member" };

  const twoFactorEnabled = session.user.twoFactorEnabled === true;
  const data: StaffData = {
    clinic,
    member,
    user: { id: session.user.id, name: session.user.name, email: session.user.email, twoFactorEnabled },
  };
  if (requiresTwoFactor(member.role) && !twoFactorEnabled) return { kind: "needs_two_factor", ...data };
  return { kind: "ok", ...data };
}
