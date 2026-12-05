import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { headers } from "next/headers";
import { getAuth } from "@/server/auth";
import { db, withTenant } from "@/server/db";
import { clinicRoles, members, supportGrants, users, type SupportMode } from "@/server/db/schema";
import { findActiveMember } from "@/server/members";
import { rememberGrants, type Grants } from "@/server/permissions/custom-grants";
import { isOwnerRole, type RoleKey } from "@/server/permissions/matrix";
import { requiresTwoFactor } from "@/server/permissions/two-factor";
import { getCurrentClinic } from "@/server/tenant";

/** Clinic states in which staff may sign in (docs/DOMAIN.md › Clinic lifecycle). */
const OPEN_STATUSES = new Set(["trial", "active", "past_due", "read_only"]);

type StaffData = {
  clinic: NonNullable<Awaited<ReturnType<typeof getCurrentClinic>>>;
  member: NonNullable<Awaited<ReturnType<typeof findActiveMember>>> & {
    readOnly?: boolean;
    /** The grants of the member's clinic-made role or of the clinic's edit of their default role; the clinic role's name. */
    grants?: Grants | null;
    customRoleName?: { ar: string; en: string | null } | null;
  };
  user: { id: string; name: string; email: string; twoFactorEnabled: boolean };
  /**
   * Set when a TebbDesk platform admin is in under a support grant. `view` is read-only; `edit` has the owner's
   * rights, with every audit row marked as support (src/server/audit.ts). Exports stay closed in both.
   */
  support?: { expiresAt: Date; mode: SupportMode };
};

export type StaffContext =
  | ({ kind: "ok" } & StaffData)
  /** Signed in and a member, but their role requires two-step login and it isn't set up yet. */
  | ({ kind: "needs_two_factor" } & StaffData)
  /** Signed in with a one-time password: the new password comes before anything else. */
  | ({ kind: "must_change_password" } & StaffData)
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

  const found = await withTenant(clinic.id, async (tx) => {
    const own = await findActiveMember(tx, session.user.id);
    if (own) {
      // A clinic-made role, or this clinic's edit of the member's default role, replaces the default grants;
      // recorded before any permission check of this request. Owners and co-owners are never customised.
      let grants: Grants | null = null;
      let customRoleName: { ar: string; en: string | null } | null = null;
      if (!isOwnerRole(own.role)) {
        if (own.customRoleId) {
          const [r] = await tx
            .select({ grants: clinicRoles.grants, nameAr: clinicRoles.nameAr, nameEn: clinicRoles.nameEn })
            .from(clinicRoles)
            .where(
              and(
                eq(clinicRoles.id, own.customRoleId),
                eq(clinicRoles.builtin, false),
                isNull(clinicRoles.archivedAt),
              ),
            );
          if (r) {
            grants = r.grants;
            customRoleName = { ar: r.nameAr, en: r.nameEn };
          }
        }
        if (!grants) {
          const [edited] = await tx
            .select({ grants: clinicRoles.grants })
            .from(clinicRoles)
            .where(
              and(
                eq(clinicRoles.clinicId, own.clinicId),
                eq(clinicRoles.baseRole, own.role as Exclude<RoleKey, "owner" | "co_owner">),
                eq(clinicRoles.builtin, true),
                isNull(clinicRoles.archivedAt),
              ),
            );
          if (edited) grants = edited.grants;
        }
      }
      rememberGrants(own.id, grants);
      return { member: { ...own, grants, customRoleName }, support: undefined };
    }
    // Not a member: a platform admin may be here under a support grant (30 minutes, read-only, audited).
    const [grant] = await tx
      .select({ expiresAt: supportGrants.expiresAt, mode: supportGrants.mode })
      .from(supportGrants)
      .where(
        and(
          eq(supportGrants.userId, session.user.id),
          isNull(supportGrants.endedAt),
          gt(supportGrants.expiresAt, new Date()),
        ),
      )
      .orderBy(desc(supportGrants.createdAt))
      .limit(1);
    if (!grant) return null;
    const [owner] = await tx
      .select()
      .from(members)
      .where(and(eq(members.role, "owner"), eq(members.status, "active")))
      .limit(1);
    if (owner) rememberGrants(owner.id, null);
    return owner
      ? {
          member: { ...owner, readOnly: grant.mode !== "edit" },
          support: { expiresAt: grant.expiresAt, mode: grant.mode },
        }
      : null;
  });
  if (!found) return { kind: "not_member" };
  if (!found.support && !OPEN_STATUSES.has(clinic.status)) return { kind: "clinic_closed" };

  const twoFactorEnabled = session.user.twoFactorEnabled === true;
  const data: StaffData = {
    clinic,
    // One read-only rule for every screen: a read-only clinic (lapsed) or a view-only support visit. `can()` then
    // refuses every write and upload, so no screen shows a control that the server would refuse.
    member: {
      ...found.member,
      readOnly:
        ("readOnly" in found.member && found.member.readOnly === true) || clinic.status === "read_only",
    },
    user: { id: session.user.id, name: session.user.name, email: session.user.email, twoFactorEnabled },
    ...(found.support ? { support: found.support } : {}),
  };
  if (found.support) return { kind: "ok", ...data };
  const [account] = await db()
    .select({ must: users.mustChangePassword })
    .from(users)
    .where(eq(users.id, session.user.id));
  if (account?.must) return { kind: "must_change_password", ...data };
  if (requiresTwoFactor(found.member.role, found.member.grants ?? null) && !twoFactorEnabled)
    return { kind: "needs_two_factor", ...data };
  return { kind: "ok", ...data };
}
