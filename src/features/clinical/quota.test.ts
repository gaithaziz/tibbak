import { describe, expect, it } from "vitest";
import { exceedsQuota, storageLimitBytes } from "./quota";

const GB = 1024 ** 3;
describe("storage quota", () => {
  it("matches the plans", () => {
    expect(storageLimitBytes("basic")).toBe(25 * GB);
    expect(storageLimitBytes("pro")).toBe(100 * GB);
    expect(storageLimitBytes("custom")).toBeNull();
  });
  it("refuses only what would go over the cap", () => {
    expect(exceedsQuota("basic", 25 * GB - 100, 100)).toBe(false);
    expect(exceedsQuota("basic", 25 * GB - 100, 101)).toBe(true);
    expect(exceedsQuota("custom", 10_000 * GB, GB)).toBe(false);
  });
});
