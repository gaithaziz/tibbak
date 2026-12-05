/**
 * Roles an owner can hand out (co-owner only by the owner, checked on the server). The owner role itself is only
 * changed by the platform. Same list as `ASSIGNABLE_ROLES` in ./service.ts (that one is server-only).
 */
export const ASSIGNABLE_ROLES = ["co_owner", "doctor", "receptionist", "accountant", "assistant"] as const;
