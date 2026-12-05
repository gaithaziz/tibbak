import { describe, expect, it } from "vitest";
import { ROLE_KEYS } from "./matrix";
import { requiresTwoFactor } from "./two-factor";

describe("requiresTwoFactor", () => {
  it("requires two-step login for owners and co-owners only", () => {
    const required = ROLE_KEYS.filter((r) => requiresTwoFactor(r));
    expect(required).toEqual(["owner", "co_owner"]);
  });
});
