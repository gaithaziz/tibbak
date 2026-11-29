import { describe, expect, it } from "vitest";
import { contrastWithWhite, deriveBrand, INK } from "./brand";

describe("brand colour", () => {
  it("keeps a colour that already reads white text at 4.5:1", () => {
    const b = deriveBrand("#0F5E58");
    expect(b.adjusted).toBe(false);
    expect(contrastWithWhite(b.brand)).toBeGreaterThanOrEqual(4.5);
  });

  it("darkens a deliberately light colour until white text passes", () => {
    const b = deriveBrand("#7fd1c7");
    expect(b.adjusted).toBe(true);
    expect(b.fellBack).toBe(false);
    expect(contrastWithWhite(b.brand)).toBeGreaterThanOrEqual(4.5);
    expect(b.brand).not.toBe("#7fd1c7");
  });

  it("falls back to ink for near-white or grey light colours", () => {
    expect(deriveBrand("#f5f5f5").brand).toBe(INK);
    expect(deriveBrand("#ffffff").fellBack).toBe(true);
  });

  it("the hover is darker than the brand and the tint is very light", () => {
    const b = deriveBrand("#2a6fdb");
    expect(contrastWithWhite(b.hover)).toBeGreaterThan(contrastWithWhite(b.brand));
    expect(contrastWithWhite(b.tint)).toBeLessThan(1.3);
  });

  it("uses the default for an invalid value", () => {
    expect(deriveBrand("nope").brand).toBe(deriveBrand("#0F5E58").brand);
  });
});
