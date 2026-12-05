import { grantsNeedTwoFactor, type Grant, type PermissionKey, type RoleKey } from "./matrix";

/**
 * Roles that must use two-step login (decided 2026-11-29, PLAN.md decisions log).
 * Owners and co-owners see money, settings and staff. The platform super-admin also requires it (built with
 * super-admin sign-in). Everyone else may turn it on for themselves.
 */
const REQUIRED: ReadonlySet<RoleKey> = new Set(["owner", "co_owner"]);

export function requiresTwoFactor(
  role: RoleKey,
  customGrants: Partial<Record<PermissionKey, Grant>> | null = null,
): boolean {
  return REQUIRED.has(role) || (customGrants !== null && grantsNeedTwoFactor(customGrants));
}
