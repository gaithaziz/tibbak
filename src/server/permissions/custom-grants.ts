import type { Grant, PermissionKey } from "./matrix";

export type Grants = Partial<Record<PermissionKey, Grant>>;

/**
 * The grants of members who have a clinic-made role (docs/PLANS-PRO-ADMIN-PLAN.md phase 5), by member id.
 *
 * Every staff page and action starts with `getStaffContext()`, which loads the member's custom role (if any) and
 * records it here before any permission check of that request; `grantOf` reads it. So a check made deep inside a
 * service with only `{ id, role }` still uses the member's real grants. Members without a custom role are recorded
 * as `null` (the default matrix applies), so a role taken away takes effect on the next request.
 */
const registry = new Map<string, Grants | null>();

export function rememberGrants(memberId: string, grants: Grants | null): void {
  registry.set(memberId, grants);
}

export function customGrantsOf(memberId: string): Grants | null {
  return registry.get(memberId) ?? null;
}

/** Tests only: forget everything recorded. */
export function clearRememberedGrants(): void {
  registry.clear();
}
