import { describe, expect, it } from "vitest";
import { expandSchedule, SCHEDULE_MAX_SESSIONS } from "./schedule";

// 2031-01-05 is a Sunday.
const first = { date: "2031-01-05", minutes: 16 * 60 };

describe("expandSchedule", () => {
  it("books Sun/Tue/Thu for four weeks, each day at its own time", () => {
    const out = expandSchedule(
      first,
      [
        { day: "tue", minutes: 17 * 60 },
        { day: "thu", minutes: 16 * 60 },
      ],
      { kind: "weeks", weeks: 4 },
    );
    expect(out).toHaveLength(12);
    expect(out.slice(0, 3)).toEqual([
      { date: "2031-01-05", minutes: 960 },
      { date: "2031-01-07", minutes: 1020 },
      { date: "2031-01-09", minutes: 960 },
    ]);
    expect(out.at(-1)).toEqual({ date: "2031-01-30", minutes: 960 });
  });

  it("the first visit's day always uses the first visit's time", () => {
    const out = expandSchedule(first, [{ day: "sun", minutes: 9 * 60 }], { kind: "weeks", weeks: 2 });
    expect(out).toEqual([
      { date: "2031-01-05", minutes: 960 },
      { date: "2031-01-12", minutes: 960 },
    ]);
  });

  it("stops after a number of sessions or on an end date", () => {
    expect(
      expandSchedule(first, [{ day: "wed", minutes: 600 }], { kind: "sessions", sessions: 5 }).map(
        (o) => o.date,
      ),
    ).toEqual(["2031-01-05", "2031-01-08", "2031-01-12", "2031-01-15", "2031-01-19"]);
    expect(
      expandSchedule(first, [{ day: "mon", minutes: 600 }], { kind: "until", until: "2031-01-13" }).map(
        (o) => o.date,
      ),
    ).toEqual(["2031-01-05", "2031-01-06", "2031-01-12", "2031-01-13"]);
  });

  it("is capped at 13 weeks and 40 visits", () => {
    const daily = (["mon", "tue", "wed", "thu", "fri", "sat"] as const).map((day) => ({ day, minutes: 600 }));
    expect(expandSchedule(first, daily, { kind: "weeks", weeks: 52 })).toHaveLength(SCHEDULE_MAX_SESSIONS);
    const weekly = expandSchedule(first, [], { kind: "until", until: "2032-01-01" });
    expect(weekly).toHaveLength(13);
  });
});
