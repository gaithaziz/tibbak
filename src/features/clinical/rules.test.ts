import { describe, expect, it } from "vitest";
import { isOverdue, maxBytesFor } from "./rules";

const now = new Date("2026-11-29T08:00:00Z");
describe("isOverdue", () => {
  const past = new Date("2026-11-28T08:00:00Z");
  it("is overdue only past due with no result yet", () => {
    expect(isOverdue({ status: "requested", dueAt: past }, now)).toBe(true);
    expect(isOverdue({ status: "scheduled", dueAt: past }, now)).toBe(true);
    expect(isOverdue({ status: "result_uploaded", dueAt: past }, now)).toBe(false);
    expect(isOverdue({ status: "reviewed", dueAt: past }, now)).toBe(false);
    expect(isOverdue({ status: "requested", dueAt: null }, now)).toBe(false);
    expect(isOverdue({ status: "requested", dueAt: new Date("2026-11-30T00:00:00Z") }, now)).toBe(false);
  });
});

describe("maxBytesFor", () => {
  it("lets X-rays be larger than photos", () => {
    expect(maxBytesFor("xray", "image/png")).toBeGreaterThan(maxBytesFor("photo", "image/jpeg"));
    expect(maxBytesFor("pdf", "application/pdf")).toBe(20 * 1024 * 1024);
  });
});
