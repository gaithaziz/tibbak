import { TIME_ZONE } from "@/lib/format";
import { addDays, dateKeyOf, localToUtc, parseHm, weekdayOf } from "@/lib/tz";

export type Slot = { practitionerId: string; start: Date; end: Date };
export type Busy = { practitionerId: string; start: Date; end: Date };
/** Local wall-clock ranges per weekday, as stored in branches.working_hours. */
export type Hours = Record<string, [string, string][] | undefined>;

export type FindSlotsInput = {
  /** Slots never start before this instant. */
  from: Date;
  practitionerIds: string[];
  hours: Hours;
  /** Active appointments (and anything else that blocks time). */
  busy: Busy[];
  durationMin: number;
  /** Free time kept around every appointment. */
  bufferMin?: number;
  count?: number;
  /** Granularity of start times inside a working range. */
  stepMin?: number;
  horizonDays?: number;
  /**
   * A practitioner's own hours, narrowing the branch's: they are only offered inside both. Missing or null = the
   * branch hours alone.
   */
  practitionerHours?: Record<string, Hours | null | undefined>;
  /** One slot per start time (the first practitioner who is free) so the choices differ in time. */
  distinctStarts?: boolean;
  timeZone?: string;
};

const MIN = 60_000;

/**
 * The next free slots: working hours − busy time − buffer, at the service's duration, across
 * practitioners. Pure: callers load hours and appointments. Working hours are local wall-clock
 * times converted with the tz database, so DST and slot boundaries stay correct.
 */
export function findFreeSlots(input: FindSlotsInput): Slot[] {
  const {
    from,
    practitionerIds,
    hours,
    busy,
    durationMin,
    bufferMin = 0,
    count = 3,
    stepMin = 15,
    horizonDays = 30,
    distinctStarts = true,
    practitionerHours = {},
    timeZone = TIME_ZONE,
  } = input;

  const out: Slot[] = [];
  const duration = durationMin * MIN;
  const buffer = bufferMin * MIN;
  const step = stepMin * MIN;
  const startDay = dateKeyOf(from, timeZone);

  const isFree = (id: string, start: number, end: number) =>
    !busy.some(
      (b) => b.practitionerId === id && b.start.getTime() < end + buffer && b.end.getTime() > start - buffer,
    );

  /** Inside this practitioner's own hours on `day` (always true when they have none set). */
  const inOwnHours = (id: string, day: string, start: number, end: number) => {
    const own = practitionerHours[id];
    if (!own) return true;
    return (own[weekdayOf(day)] ?? []).some(
      ([o, c]) =>
        localToUtc(day, parseHm(o), timeZone).getTime() <= start &&
        localToUtc(day, parseHm(c), timeZone).getTime() >= end,
    );
  };

  for (let i = 0; i <= horizonDays && out.length < count; i++) {
    const day = addDays(startDay, i);
    const ranges = hours[weekdayOf(day)] ?? [];
    for (const [open, close] of ranges) {
      const rangeStart = localToUtc(day, parseHm(open), timeZone).getTime();
      const rangeEnd = localToUtc(day, parseHm(close), timeZone).getTime();
      for (let s = rangeStart; s + duration <= rangeEnd && out.length < count; s += step) {
        if (s < from.getTime()) continue;
        for (const id of practitionerIds) {
          if (!inOwnHours(id, day, s, s + duration) || !isFree(id, s, s + duration)) continue;
          out.push({ practitionerId: id, start: new Date(s), end: new Date(s + duration) });
          if (distinctStarts || out.length >= count) break;
        }
      }
    }
  }
  return out.slice(0, count);
}
