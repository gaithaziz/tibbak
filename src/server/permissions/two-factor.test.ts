import { describe, expect, it } from "vitest";
import { ROLE_KEYS } from "./matrix";
import { requiresTwoFactor } from "./two-factor";

describe("requiresTwoFactor", () => {
  it("requires two-step login for owners only", () => {
    const required = ROLE_KEYS.filter(requiresTwoFactor);
    expect(required).toEqual(["owner"]);
  });
});
