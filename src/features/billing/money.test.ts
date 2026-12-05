import { describe, expect, it } from "vitest";
import {
  allocate,
  changeDue,
  discountFor,
  invoiceTotal,
  outstanding,
  statusAfterPayment,
  visitLines,
} from "./money";

describe("discountFor", () => {
  it("is a whole number of fils, rounded half up", () => {
    expect(discountFor(35_000, 10)).toBe(3_500);
    expect(discountFor(35_000, 15)).toBe(5_250);
    expect(discountFor(1_005, 10)).toBe(101); // 100.5 → 101
    expect(discountFor(1_004, 10)).toBe(100); // 100.4 → 100
    expect(discountFor(999, 33)).toBe(330); // 329.67 → 330
    expect(discountFor(12_345, 0)).toBe(0);
    expect(discountFor(12_345, 100)).toBe(12_345);
  });
  it("rejects bad input instead of producing a float", () => {
    expect(() => discountFor(1000, 10.5)).toThrow();
    expect(() => discountFor(1000, 101)).toThrow();
    expect(() => discountFor(-1, 10)).toThrow();
    expect(() => discountFor(10.5, 10)).toThrow();
  });
});

describe("totals and change", () => {
  it("computes invoice total and outstanding", () => {
    expect(invoiceTotal(70_000, 7_000)).toBe(63_000);
    expect(outstanding(63_000, 20_000)).toBe(43_000);
  });
  it("gives change only when more was received", () => {
    expect(changeDue(50_000, 35_000)).toBe(15_000);
    expect(changeDue(35_000, 35_000)).toBe(0);
    expect(changeDue(20_000, 35_000)).toBe(0);
  });
});

describe("allocate", () => {
  const owed = [
    { id: "old", outstandingFils: 10_000 },
    { id: "new", outstandingFils: 35_000 },
  ];
  it("pays the oldest first", () => {
    expect(allocate(owed, 15_000)).toEqual([
      { id: "old", amountFils: 10_000 },
      { id: "new", amountFils: 5_000 },
    ]);
    expect(allocate(owed, 4_000)).toEqual([{ id: "old", amountFils: 4_000 }]);
  });
  it("refuses zero, negative, fractional and over-payment", () => {
    for (const bad of [0, -5, 0.5, 45_001]) expect(allocate(owed, bad)).toBeNull();
    expect(allocate(owed, 45_000)).toHaveLength(2);
  });
});

describe("statusAfterPayment", () => {
  it("follows the invoice state machine", () => {
    expect(statusAfterPayment(35_000, 0)).toBe("issued");
    expect(statusAfterPayment(35_000, 10_000)).toBe("partially_paid");
    expect(statusAfterPayment(35_000, 35_000)).toBe("paid");
    expect(statusAfterPayment(0, 0)).toBe("paid");
  });
});

describe("visitLines", () => {
  const l = (appointmentId: string | null, n: number) => ({ appointmentId, n });
  it("takes every line of the latest visit, including services added at checkout", () => {
    expect(visitLines([l("a", 1), l("b", 2), l("b", 3)]).map((x) => x.n)).toEqual([2, 3]);
  });
  it("takes a loose last line (a package sale) alone, and nothing from an empty invoice", () => {
    expect(visitLines([l("a", 1), l(null, 2)]).map((x) => x.n)).toEqual([2]);
    expect(visitLines([])).toEqual([]);
  });
});
