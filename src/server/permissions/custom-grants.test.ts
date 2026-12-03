import { afterEach, describe, expect, it } from "vitest";
import { can, grantOf, navFor } from "./can";
import { clearRememberedGrants, rememberGrants } from "./custom-grants";
import { grantsNeedTwoFactor } from "./matrix";
import { requiresTwoFactor } from "./two-factor";

afterEach(() => clearRememberedGrants());

describe("custom role grants", () => {
  it("replace the default matrix for that member only", () => {
    const rec = { id: "m1", role: "receptionist" as const };
    expect(can(rec, "finance.view")).toBe(false);
    rememberGrants("m1", { "finance.view": { level: "full" }, "appointments.view_book": { level: "full" } });
    expect(can(rec, "finance.view")).toBe(true);
    // Everything not in the custom role is gone, even what the base role had.
    expect(can(rec, "cashbox.manage")).toBe(false);
    expect(can({ id: "m2", role: "receptionist" }, "cashbox.manage")).toBe(true);
    expect(navFor(rec)).toContain("finance");
  });

  it("grants passed on the member win over the recorded ones; a recorded null means the defaults", () => {
    rememberGrants("m1", null);
    expect(can({ id: "m1", role: "receptionist" }, "cashbox.manage")).toBe(true);
    expect(can({ id: "m1", role: "receptionist", grants: {} }, "cashbox.manage")).toBe(false);
  });

  it("never touch the owner", () => {
    rememberGrants("o1", {});
    expect(grantOf({ id: "o1", role: "owner" }, "settings.manage")).toEqual({ level: "full" });
  });

  it("a powerful custom role needs two-step login", () => {
    expect(grantsNeedTwoFactor({ "team.manage": { level: "full" } })).toBe(true);
    expect(grantsNeedTwoFactor({ "finance.view": { level: "own" } })).toBe(false);
    expect(requiresTwoFactor("receptionist", { "settings.manage": { level: "full" } })).toBe(true);
    expect(requiresTwoFactor("receptionist", null)).toBe(false);
  });
});
