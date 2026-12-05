import { customGrantsOf, type Grants } from "./custom-grants";
import { DEFAULT_MATRIX, isOwnerRole, type Grant, type PermissionKey, type RoleKey } from "./matrix";

export type MemberForPermissions = {
  id: string;
  role: RoleKey;
  /** Per-member discount limit; overrides the role default. */
  discountLimitPct?: number | null;
  /** A platform admin looking in under a support grant: never allowed to write or upload. */
  readOnly?: boolean;
  /** A clinic-made role's grants; when absent, the ones recorded for this member by the staff context (if any). */
  grants?: Grants | null;
};

export type PermissionContext = {
  /** What the caller wants to do. Defaults to "read". */
  mode?: "read" | "write" | "upload";
  /** For "own" grants: the caller has checked the resource belongs to this member. */
  ownedByMember?: boolean;
  /** For discount limits: the discount being applied, in percent. */
  percent?: number;
};

/** The member's grant for a permission, or undefined. Use it to scope list queries ("own" → filter). */
export function grantOf(member: MemberForPermissions, key: PermissionKey): Grant | undefined {
  // The owner and co-owners are never customised. A clinic role, or the clinic's own edit of a default role, replaces
  // the default matrix completely (it was built from it).
  if (isOwnerRole(member.role)) return DEFAULT_MATRIX[member.role][key];
  const custom = member.grants ?? customGrantsOf(member.id);
  if (custom) return custom[key];
  return DEFAULT_MATRIX[member.role]?.[key];
}

/**
 * Server-side permission check. Call it in every server action and route handler
 * (CLAUDE.md › Non-negotiables). Hiding UI is not enough.
 */
export function can(member: MemberForPermissions, key: PermissionKey, ctx: PermissionContext = {}): boolean {
  const grant = grantOf(member, key);
  if (!grant) return false;
  const mode = ctx.mode ?? "read";
  if (member.readOnly && mode !== "read") return false;

  switch (grant.level) {
    case "full":
      return true;
    case "own":
      return ctx.ownedByMember === true;
    case "read":
      return mode === "read";
    case "upload_only":
      return mode === "upload";
    case "limit": {
      if (ctx.percent === undefined) return true; // may open the discount control
      const limit = member.discountLimitPct ?? grant.maxPct;
      return ctx.percent >= 0 && ctx.percent <= limit;
    }
  }
}

/** Top-bar navigation per role (docs/DESIGN.md › Layout). */
export type NavKey = "today" | "calendar" | "patients" | "cashbox" | "finance" | "settings";

export function navFor(member: MemberForPermissions): NavKey[] {
  const nav: NavKey[] = [];
  if (can(member, "appointments.view_book", { ownedByMember: true })) nav.push("today", "calendar");
  if (can(member, "patients.manage")) nav.push("patients");
  // Reception: ... المرضى · الصندوق. Owner and accountant add المالية (the cash box stays reachable for them too).
  if (can(member, "cashbox.manage")) nav.push("cashbox");
  // Owner and accountant see the whole book; a doctor sees their own income on the same screen.
  if (grantOf(member, "finance.view")) nav.push("finance");
  if (can(member, "settings.manage")) nav.push("settings");
  return nav;
}
