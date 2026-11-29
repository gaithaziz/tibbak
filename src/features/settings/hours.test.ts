import { describe, expect, it } from "vitest";
import { compactHours, normalizeHours, workingHoursSchema } from "./hours";

describe("working hours", () => {
  it("accepts up to two ordered ranges per day and fills missing days", () => {
    const r = workingHoursSchema.safeParse({
      sat: [
        ["09:00", "13:00"],
        ["14:00", "17:00"],
      ],
    });
    expect(r.success).toBe(true);
    if (r.success) expect((r.data as Record<string, unknown>).sun).toEqual([]);
  });

  it("refuses three ranges, end before start, overlap and bad times", () => {
    const codes = (v: unknown) => {
      const r = workingHoursSchema.safeParse(v);
      return r.success ? [] : r.error.issues.map((i) => i.message);
    };
    expect(
      codes({
        sat: [
          ["09:00", "10:00"],
          ["11:00", "12:00"],
          ["13:00", "14:00"],
        ],
      }),
    ).toContain("tooManyRanges");
    expect(codes({ sat: [["13:00", "09:00"]] })).toContain("endBeforeStart");
    expect(
      codes({
        sat: [
          ["09:00", "13:00"],
          ["12:00", "15:00"],
        ],
      }),
    ).toContain("overlap");
    expect(codes({ sat: [["9:00", "13:00"]] })).toContain("timeInvalid");
  });

  it("drops closed days when stored", () => {
    const h = normalizeHours({ mon: [["09:00", "12:00"]] });
    expect(compactHours(h)).toEqual({ mon: [["09:00", "12:00"]] });
  });
});
