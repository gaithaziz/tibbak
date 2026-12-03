import { addDays, weekdayOf, type WeekdayKey } from "@/lib/tz";

/**
 * A patient's visit schedule ("Sun, Tue and Thu at 4:00 for a month"): the days of the week, each with its time, and
 * when it ends. Pure, so the booking dialog's preview and the server expand it the same way.
 *
 * Capped at 13 weeks and 40 visits so a typo can't fill a year of the calendar; a longer course is booked again
 * when this one is nearly done.
 */
export const SCHEDULE_MAX_WEEKS = 13;
export const SCHEDULE_MAX_SESSIONS = 40;

export type ScheduleDay = { day: WeekdayKey; minutes: number };
export type ScheduleEnd =
  | { kind: "weeks"; weeks: number }
  | { kind: "sessions"; sessions: number }
  | { kind: "until"; until: string };

export type Occurrence = { date: string; minutes: number };

/**
 * Every visit of the schedule from `first` (a date key, the first visit's day) onward. The first visit's own weekday
 * always takes the first visit's time, so the schedule starts exactly where staff picked.
 */
export function expandSchedule(first: Occurrence, days: ScheduleDay[], end: ScheduleEnd): Occurrence[] {
  const times = new Map<WeekdayKey, number>(days.map((d) => [d.day, d.minutes]));
  times.set(weekdayOf(first.date), first.minutes);
  const lastDay = SCHEDULE_MAX_WEEKS * 7;
  const out: Occurrence[] = [];
  for (let i = 0; i < lastDay && out.length < SCHEDULE_MAX_SESSIONS; i++) {
    const date = addDays(first.date, i);
    if (end.kind === "weeks" && i >= 7 * Math.max(1, Math.floor(end.weeks))) break;
    if (end.kind === "until" && date > end.until) break;
    if (end.kind === "sessions" && out.length >= Math.max(1, Math.floor(end.sessions))) break;
    const minutes = times.get(weekdayOf(date));
    if (minutes !== undefined) out.push({ date, minutes });
  }
  return out;
}
