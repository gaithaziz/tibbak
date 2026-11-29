import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  daysInMonth,
  dateKeyOf,
  dayBounds,
  localToUtc,
  minutesOfDay,
  weekdayOf,
} from "./tz";

describe("tz helpers", () => {
  it("converts Amman wall-clock to UTC (UTC+3 all year since 2022)", () => {
    expect(localToUtc("2026-11-29", 9 * 60).toISOString()).toBe("2026-11-29T06:00:00.000Z");
    expect(localToUtc("2026-07-01", 9 * 60).toISOString()).toBe("2026-07-01T06:00:00.000Z");
  });

  it("uses the tz database, not a fixed offset (London changes with DST)", () => {
    expect(localToUtc("2026-07-01", 9 * 60, "Europe/London").toISOString()).toBe("2026-07-01T08:00:00.000Z");
    expect(localToUtc("2026-12-01", 9 * 60, "Europe/London").toISOString()).toBe("2026-12-01T09:00:00.000Z");
  });

  it("finds the local day around midnight", () => {
    expect(dateKeyOf(new Date("2026-11-29T21:30:00Z"))).toBe("2026-11-30"); // 00:30 Amman
    expect(dateKeyOf(new Date("2026-11-29T20:59:00Z"))).toBe("2026-11-29");
    expect(minutesOfDay(new Date("2026-11-29T21:30:00Z"))).toBe(30);
  });

  it("does calendar arithmetic and weekdays", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(weekdayOf("2026-11-29")).toBe("sun");
    expect(dayBounds("2026-11-29").start.toISOString()).toBe("2026-11-28T21:00:00.000Z");
  });
});

describe("month helpers", () => {
  it("moves by whole months from any day, across year ends", () => {
    expect(addMonths("2026-11-29", 0)).toBe("2026-11-01");
    expect(addMonths("2026-11-29", 1)).toBe("2026-12-01");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-01");
    expect(addMonths("2026-01-31", -1)).toBe("2025-12-01");
  });
  it("knows month lengths, leap years included", () => {
    expect(daysInMonth("2026-11-05")).toBe(30);
    expect(daysInMonth("2028-02-10")).toBe(29);
    expect(daysInMonth("2026-02-10")).toBe(28);
  });
});
