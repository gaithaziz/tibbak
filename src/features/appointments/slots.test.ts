import { describe, expect, it } from "vitest";
import { findFreeSlots } from "./slots";

// 2026-11-29 is a Sunday. Amman is UTC+3, so 09:00 local = 06:00Z.
const hours = {
  sun: [
    ["09:00", "13:00"],
    ["14:00", "17:00"],
  ] as [string, string][],
};
const at = (t: string) => new Date(`2026-11-29T${t}:00Z`);
const iso = (s: { start: Date }) => s.start.toISOString().slice(11, 16);
const base = { from: at("00:00"), practitionerIds: ["a"], hours, busy: [], durationMin: 30 };

describe("findFreeSlots", () => {
  it("starts at opening time in Amman, in 15-minute steps", () => {
    const slots = findFreeSlots({ ...base, count: 3 });
    expect(slots.map(iso)).toEqual(["06:00", "06:15", "06:30"]);
  });

  it("skips busy time and keeps the end boundary exclusive", () => {
    const busy = [{ practitionerId: "a", start: at("06:00"), end: at("06:30") }];
    expect(findFreeSlots({ ...base, busy, count: 1 }).map(iso)).toEqual(["06:30"]);
  });

  it("applies the buffer around appointments", () => {
    const busy = [{ practitionerId: "a", start: at("06:00"), end: at("06:30") }];
    expect(findFreeSlots({ ...base, busy, bufferMin: 15, count: 1 }).map(iso)).toEqual(["06:45"]);
  });

  it("never starts before `from` and never runs past closing", () => {
    // Close is 13:00 local = 10:00Z, so the last 30-minute start is 09:30Z; the next range opens 14:00 local = 11:00Z.
    expect(findFreeSlots({ ...base, from: at("09:40"), count: 2 }).map(iso)).toEqual(["11:00", "11:15"]);
    expect(findFreeSlots({ ...base, from: at("09:31"), count: 1 }).map(iso)).toEqual(["11:00"]);
  });

  it("allows a slot that ends exactly at closing time", () => {
    const slots = findFreeSlots({ ...base, from: at("09:30"), count: 1 });
    expect(iso(slots[0])).toBe("09:30"); // 12:30–13:00 local
  });

  it("skips closed days", () => {
    const slots = findFreeSlots({ ...base, hours: { mon: [["10:00", "11:00"]] }, count: 1 });
    expect(slots[0].start.toISOString()).toBe("2026-11-30T07:00:00.000Z");
  });

  it("offers different times across practitioners, first free practitioner wins", () => {
    const busy = [{ practitionerId: "a", start: at("06:00"), end: at("06:15") }];
    const slots = findFreeSlots({ ...base, practitionerIds: ["a", "b"], busy, count: 2 });
    expect(slots.map((s) => [iso(s), s.practitionerId])).toEqual([
      ["06:00", "b"],
      ["06:15", "a"],
    ]);
  });

  it("can return every practitioner for the same time", () => {
    const slots = findFreeSlots({ ...base, practitionerIds: ["a", "b"], distinctStarts: false, count: 2 });
    expect(slots.map((s) => [iso(s), s.practitionerId])).toEqual([
      ["06:00", "a"],
      ["06:00", "b"],
    ]);
  });

  it("returns nothing when nobody ever works", () => {
    expect(findFreeSlots({ ...base, hours: {}, horizonDays: 10 })).toEqual([]);
  });

  it("handles local midnight: late evening UTC is already the next Amman day", () => {
    // 21:30Z on Sunday is 00:30 Monday in Amman, so Monday hours apply.
    const slots = findFreeSlots({
      ...base,
      from: at("21:30"),
      hours: { mon: [["09:00", "10:00"]] },
      count: 1,
    });
    expect(slots[0].start.toISOString()).toBe("2026-11-30T06:00:00.000Z");
  });
});
