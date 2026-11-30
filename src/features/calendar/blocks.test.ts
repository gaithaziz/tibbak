import { describe, expect, it } from "vitest";
import { localToUtc } from "@/lib/tz";
import { blockedReason, blocksOnDay, expandBlocks, type BlockRule } from "./blocks";

const rule = (over: Partial<BlockRule>): BlockRule => ({
  id: "b1",
  practitionerId: null,
  kind: "once",
  reason: "عطلة",
  startsAt: null,
  endsAt: null,
  weekday: null,
  fromMin: null,
  toMin: null,
  activeFrom: null,
  activeUntil: null,
  ...over,
});

// 2030-01-06 is a Sunday.
const at = (day: string, hm: string) => {
  const [h, m] = hm.split(":").map(Number);
  return localToUtc(day, h * 60 + m);
};

describe("expandBlocks", () => {
  it("keeps a one-off block only when it touches the range", () => {
    const r = rule({ startsAt: at("2030-01-06", "10:00"), endsAt: at("2030-01-06", "12:00") });
    expect(expandBlocks([r], at("2030-01-06", "00:00"), at("2030-01-07", "00:00"))).toHaveLength(1);
    expect(expandBlocks([r], at("2030-01-07", "00:00"), at("2030-01-08", "00:00"))).toHaveLength(0);
  });

  it("repeats a weekly block on its weekday only, inside its dates", () => {
    const r = rule({
      kind: "weekly",
      weekday: "sun",
      fromMin: 600,
      toMin: 720,
      activeFrom: "2030-01-13",
      activeUntil: "2030-01-20",
    });
    const out = expandBlocks([r], at("2030-01-06", "00:00"), at("2030-01-28", "00:00"));
    expect(out.map((b) => b.start.getTime())).toEqual([
      at("2030-01-13", "10:00").getTime(),
      at("2030-01-20", "10:00").getTime(),
    ]);
  });

  it("lets a weekly block run to the end of the day (1440)", () => {
    const r = rule({ kind: "weekly", weekday: "sun", fromMin: 960, toMin: 1440 });
    const [b] = expandBlocks([r], at("2030-01-06", "00:00"), at("2030-01-07", "00:00"));
    expect(b.end.getTime()).toBe(at("2030-01-07", "00:00").getTime());
  });
});

describe("blockedReason", () => {
  const intervals = expandBlocks(
    [
      rule({
        id: "all",
        startsAt: at("2030-01-06", "09:00"),
        endsAt: at("2030-01-06", "10:00"),
        reason: "عطلة",
      }),
      rule({
        id: "dr",
        practitionerId: "d1",
        startsAt: at("2030-01-06", "11:00"),
        endsAt: at("2030-01-06", "12:00"),
        reason: "دورة",
      }),
    ],
    at("2030-01-06", "00:00"),
    at("2030-01-07", "00:00"),
  );
  it("applies clinic-wide blocks to everyone and personal ones to their owner", () => {
    expect(blockedReason(intervals, "d2", at("2030-01-06", "09:30"), at("2030-01-06", "09:50"))).toBe("عطلة");
    expect(blockedReason(intervals, "d1", at("2030-01-06", "11:30"), at("2030-01-06", "11:50"))).toBe("دورة");
    expect(blockedReason(intervals, "d2", at("2030-01-06", "11:30"), at("2030-01-06", "11:50"))).toBeNull();
  });
  it("treats touching ends as free", () => {
    expect(blockedReason(intervals, "d1", at("2030-01-06", "10:00"), at("2030-01-06", "10:30"))).toBeNull();
  });
});

describe("blocksOnDay", () => {
  it("lists the blocks touching a local day, in time order", () => {
    const all = expandBlocks(
      [
        rule({ id: "b", startsAt: at("2030-01-06", "12:00"), endsAt: at("2030-01-06", "13:00") }),
        rule({ id: "a", startsAt: at("2030-01-06", "09:00"), endsAt: at("2030-01-07", "10:00") }),
      ],
      at("2030-01-05", "00:00"),
      at("2030-01-09", "00:00"),
    );
    expect(blocksOnDay(all, "2030-01-06").map((b) => b.blockId)).toEqual(["a", "b"]);
    expect(blocksOnDay(all, "2030-01-07").map((b) => b.blockId)).toEqual(["a"]);
    expect(blocksOnDay(all, "2030-01-08")).toEqual([]);
  });
});
