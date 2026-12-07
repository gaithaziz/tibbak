import { describe, expect, it } from "vitest";
import { can, grantOf, navFor, type MemberForPermissions } from "./can";
import { PERMISSION_KEYS } from "./matrix";

const as = (role: MemberForPermissions["role"], extra: Partial<MemberForPermissions> = {}) => ({
  id: "m1",
  role,
  ...extra,
});

describe("receptionist", () => {
  const r = as("receptionist");

  it("books, registers patients and collects payments", () => {
    expect(can(r, "appointments.view_book")).toBe(true);
    expect(can(r, "appointments.move_cancel", { mode: "write" })).toBe(true);
    expect(can(r, "patients.manage", { mode: "write" })).toBe(true);
    expect(can(r, "payments.collect", { mode: "write" })).toBe(true);
    expect(can(r, "cashbox.manage", { mode: "write" })).toBe(true);
  });

  it("never sees clinical data, finance reports or settings", () => {
    expect(can(r, "clinical.view_edit")).toBe(false);
    expect(can(r, "chart.view_edit")).toBe(false);
    expect(can(r, "finance.view")).toBe(false);
    expect(can(r, "settings.manage")).toBe(false);
    expect(can(r, "team.manage")).toBe(false);
  });

  it("can upload test results but not view them", () => {
    expect(can(r, "orders.results", { mode: "upload" })).toBe(true);
    expect(can(r, "orders.results", { mode: "read" })).toBe(false);
  });

  it("gives discounts up to 10% unless the owner set another limit", () => {
    expect(can(r, "payments.discount", { percent: 10 })).toBe(true);
    expect(can(r, "payments.discount", { percent: 11 })).toBe(false);
    expect(can(as("receptionist", { discountLimitPct: 15 }), "payments.discount", { percent: 15 })).toBe(
      true,
    );
  });

  it("gets the receptionist menu", () => {
    expect(navFor(r)).toEqual(["today", "calendar", "patients", "cashbox"]);
  });
});

describe("doctor", () => {
  const d = as("doctor");

  it("sees and writes every patient's clinical record in the clinic", () => {
    expect(can(d, "clinical.view_edit")).toBe(true);
    expect(can(d, "clinical.view_edit", { mode: "write" })).toBe(true);
  });

  it("sees only their own income", () => {
    expect(grantOf(d, "finance.view")).toEqual({ level: "own" });
    expect(can(d, "payments.collect")).toBe(false);
  });

  it("has finance (own income) but no cash box in the menu", () => {
    expect(navFor(d)).toEqual(["today", "calendar", "patients", "finance"]);
  });
});

describe("assistant", () => {
  it("reads clinical records but cannot edit them", () => {
    const a = as("assistant");
    expect(can(a, "clinical.view_edit", { mode: "read" })).toBe(true);
    expect(can(a, "clinical.view_edit", { mode: "write" })).toBe(false);
  });
});

describe("owner", () => {
  it("can do everything and gets the full menu", () => {
    const o = as("owner");
    expect(can(o, "settings.manage", { mode: "write" })).toBe(true);
    expect(can(o, "payments.discount", { percent: 100 })).toBe(true);
    expect(can(o, "payments.delete", { mode: "write" })).toBe(true);
    expect(can(as("co_owner"), "payments.delete", { mode: "write" })).toBe(true);
    // Deleting a receipt is the owners' power; the others get it only through a custom role.
    for (const r of ["doctor", "receptionist", "accountant", "assistant"] as const)
      expect(can(as(r), "payments.delete", { mode: "write" })).toBe(false);
    expect(
      can(as("receptionist", { grants: { "payments.delete": { level: "full" } } }), "payments.delete"),
    ).toBe(true);
    expect(navFor(o)).toEqual(["today", "calendar", "patients", "cashbox", "finance", "settings"]);
  });
});

describe("accountant", () => {
  it("gets the cash box and finance, no clinical screens", () => {
    expect(navFor(as("accountant"))).toEqual(["cashbox", "finance"]);
  });

  it("a read-only member (support access) can read everything but never write or upload", () => {
    const support = { id: "m", role: "owner" as const, readOnly: true };
    expect(can(support, "patients.manage")).toBe(true);
    expect(can(support, "patients.manage", { mode: "write" })).toBe(false);
    expect(can(support, "settings.manage", { mode: "write" })).toBe(false);
    expect(can(support, "payments.collect", { mode: "upload" })).toBe(false);
  });
});

describe("co-owner", () => {
  it("has every permission, and grants given for the member never narrow it", () => {
    const c = as("co_owner", { grants: { "finance.view": { level: "own" } } });
    for (const key of PERMISSION_KEYS) expect(can(c, key, { mode: "write" })).toBe(true);
    expect(navFor(c)).toEqual(navFor(as("owner")));
  });
});

describe("a clinic's edit of a default role", () => {
  it("replaces the default grants for that member", () => {
    const r = as("receptionist", { grants: { "finance.view": { level: "full" } } });
    expect(can(r, "finance.view")).toBe(true);
    expect(can(r, "payments.collect", { mode: "write" })).toBe(false);
  });
});
