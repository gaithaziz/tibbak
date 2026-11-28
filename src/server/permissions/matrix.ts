/**
 * Default roles and permissions: docs/DOMAIN.md › Roles and permissions.
 * Change this file and that table together.
 */

export const ROLE_KEYS = ["owner", "doctor", "receptionist", "accountant", "assistant"] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

export const PERMISSION_KEYS = [
  "appointments.view_book",
  "appointments.move_cancel",
  "patients.manage",
  "clinical.view_edit",
  "chart.view_edit",
  "orders.results",
  "payments.collect",
  "payments.discount",
  "cashbox.manage",
  "finance.view",
  "team.manage",
  "settings.manage",
] as const;
export type PermissionKey = (typeof PERMISSION_KEYS)[number];

/**
 * full        – unrestricted within the clinic
 * own         – only resources tied to this member (their appointments, patients, income)
 * read        – view only
 * upload_only – may add (e.g. a test result file) but not view
 * limit       – allowed up to a percentage (discounts)
 */
export type Grant =
  | { level: "full" }
  | { level: "own" }
  | { level: "read" }
  | { level: "upload_only" }
  | { level: "limit"; maxPct: number };

const full: Grant = { level: "full" };
const own: Grant = { level: "own" };
const read: Grant = { level: "read" };
const uploadOnly: Grant = { level: "upload_only" };
const upTo = (maxPct: number): Grant => ({ level: "limit", maxPct });

export const DEFAULT_MATRIX: Record<RoleKey, Partial<Record<PermissionKey, Grant>>> = {
  owner: Object.fromEntries(PERMISSION_KEYS.map((k) => [k, full])) as Record<PermissionKey, Grant>,
  doctor: {
    "appointments.view_book": own,
    "appointments.move_cancel": own,
    "patients.manage": full,
    "clinical.view_edit": own,
    "chart.view_edit": full,
    "orders.results": full,
    "payments.discount": upTo(20),
    "finance.view": own,
  },
  receptionist: {
    "appointments.view_book": full,
    "appointments.move_cancel": full,
    "patients.manage": full,
    "orders.results": uploadOnly,
    "payments.collect": full,
    "payments.discount": upTo(10),
    "cashbox.manage": full,
  },
  accountant: {
    "payments.collect": full,
    "payments.discount": full,
    "cashbox.manage": full,
    "finance.view": full,
  },
  assistant: {
    "appointments.view_book": full,
    "patients.manage": full,
    "clinical.view_edit": read,
    "chart.view_edit": read,
    "orders.results": full,
  },
};
