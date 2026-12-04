import { describe, expect, it } from "vitest";
import {
  generateOneTimePassword,
  lifecycleStatus,
  paymentPeriod,
  resumeStatus,
  practitionerLimit,
  storageLimit,
  suggestedAmountFils,
} from "./rules";

const d = (s: string) => new Date(s);
const base = { trialEndsAt: d("2026-12-01T00:00:00Z"), paidUntil: null as Date | null };

describe("lifecycleStatus", () => {
  it("keeps a trial until it ends, then grace, read-only and suspended by days overdue", () => {
    expect(lifecycleStatus({ ...base, status: "trial" }, d("2026-11-30T00:00:00Z"))).toBe("trial");
    expect(lifecycleStatus({ ...base, status: "trial" }, d("2026-12-05T00:00:00Z"))).toBe("past_due");
    expect(lifecycleStatus({ ...base, status: "past_due" }, d("2026-12-10T00:00:00Z"))).toBe("read_only");
    expect(lifecycleStatus({ ...base, status: "read_only" }, d("2027-01-15T00:00:00Z"))).toBe("suspended");
  });
  it("never changes a status inside the covered period, so manual changes survive the nightly pass", () => {
    const paid = { trialEndsAt: base.trialEndsAt, paidUntil: d("2027-01-01T00:00:00Z") };
    for (const status of ["trial", "active", "past_due", "read_only", "suspended"] as const) {
      expect(lifecycleStatus({ ...paid, status }, d("2026-12-15T00:00:00Z"))).toBe(status);
    }
    expect(lifecycleStatus({ ...base, status: "active" }, d("2026-11-15T00:00:00Z"))).toBe("active");
  });
  it("still moves down after coverage ends and never moves back up without a payment", () => {
    const paid = { trialEndsAt: base.trialEndsAt, paidUntil: d("2027-01-01T00:00:00Z") };
    expect(lifecycleStatus({ ...paid, status: "active" }, d("2027-01-05T00:00:00Z"))).toBe("past_due");
    expect(lifecycleStatus({ ...base, status: "suspended" }, d("2026-12-05T00:00:00Z"))).toBe("suspended");
  });
  it("never archives on its own", () => {
    expect(lifecycleStatus({ ...base, status: "archived" }, d("2030-01-01T00:00:00Z"))).toBe("archived");
  });
});

describe("resumeStatus", () => {
  it("brings a paused clinic back to active while its period lasts, or when nothing has been paid yet", () => {
    expect(resumeStatus({ ...base, status: "suspended" }, d("2026-11-20T00:00:00Z"))).toBe("active");
    const never = { trialEndsAt: null, paidUntil: null };
    expect(resumeStatus({ ...never, status: "suspended" }, d("2027-06-01T00:00:00Z"))).toBe("active");
    const paid = { trialEndsAt: null, paidUntil: d("2027-01-01T00:00:00Z") };
    expect(resumeStatus({ ...paid, status: "archived" }, d("2026-12-20T00:00:00Z"))).toBe("active");
  });

  it("lands where the dates say when the period has lapsed, and refuses once it would be suspended", () => {
    expect(resumeStatus({ ...base, status: "suspended" }, d("2026-12-03T00:00:00Z"))).toBe("past_due");
    expect(resumeStatus({ ...base, status: "suspended" }, d("2026-12-20T00:00:00Z"))).toBe("read_only");
    expect(resumeStatus({ ...base, status: "suspended" }, d("2027-02-01T00:00:00Z"))).toBeNull();
  });
});

describe("paymentPeriod", () => {
  it("starts today when nothing is paid yet, and ends the day before the same date next month", () => {
    const p = paymentPeriod({ trialEndsAt: null, paidUntil: null }, 1, d("2026-11-29T10:00:00Z"));
    expect(p).toMatchObject({ periodStart: "2026-11-29", periodEnd: "2026-12-28" });
    expect(p.paidUntil.toISOString()).toBe("2026-12-28T21:00:00.000Z"); // midnight Amman after the last day
  });
  it("continues straight after a paid period that hasn't ended", () => {
    const p = paymentPeriod(
      { trialEndsAt: null, paidUntil: d("2026-12-28T21:00:00Z") },
      12,
      d("2026-12-20T10:00:00Z"),
    );
    expect(p).toMatchObject({ periodStart: "2026-12-29", periodEnd: "2027-12-28" });
  });
  it("restarts from today after a lapse", () => {
    const p = paymentPeriod(
      { trialEndsAt: null, paidUntil: d("2026-10-01T21:00:00Z") },
      1,
      d("2026-11-29T10:00:00Z"),
    );
    expect(p.periodStart).toBe("2026-11-29");
  });
  it("clamps to the end of a shorter month", () => {
    const p = paymentPeriod({ trialEndsAt: null, paidUntil: null }, 1, d("2027-01-31T10:00:00Z"));
    expect(p).toMatchObject({ periodStart: "2027-01-31", periodEnd: "2027-02-27" });
  });
});

describe("plan limits and prices", () => {
  it("counts seats and storage per plan, with overrides", () => {
    expect(practitionerLimit("basic", 0)).toBe(3);
    expect(practitionerLimit("pro", 2)).toBe(10);
    expect(practitionerLimit("custom", 0)).toBeNull();
    expect(storageLimit("basic", null)).toBe(25 * 1024 ** 3);
    expect(storageLimit("basic", 50)).toBe(50 * 1024 ** 3);
  });
  it("suggests the price with tax included; a year is 10 months", () => {
    expect(suggestedAmountFils("basic", 1, 0)).toBe(20_000);
    expect(suggestedAmountFils("basic", 12, 0)).toBe(200_000);
    expect(suggestedAmountFils("pro", 1, 2)).toBe(49_000);
    expect(suggestedAmountFils("custom", 1, 0)).toBeNull();
  });
});

describe("generateOneTimePassword", () => {
  it("is 12 readable characters and different each time", () => {
    const a = generateOneTimePassword();
    expect(a).toMatch(/^[a-zA-Z2-9]{12}$/);
    expect(a).not.toMatch(/[0O1lI]/);
    expect(generateOneTimePassword()).not.toBe(a);
  });
});
