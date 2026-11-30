import { TIME_ZONE } from "./format";

/**
 * Wall-clock ↔ UTC conversion with the IANA tz database (never fixed offsets).
 * A "date key" is a local calendar day as `YYYY-MM-DD`; "minutes" count from local midnight.
 */

const WEEKDAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type WeekdayKey = (typeof WEEKDAY_KEYS)[number];

function offsetMs(at: Date, tz: string): number {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (t: Intl.DateTimeFormatPartTypes) => Number(p.find((x) => x.type === t)?.value);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return asUtc - Math.floor(at.getTime() / 1000) * 1000;
}

/** The local calendar day of an instant. */
export function dateKeyOf(at: Date, tz: string = TIME_ZONE): string {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
  return p; // en-CA formats as YYYY-MM-DD
}

/** Minutes since local midnight for an instant. */
export function minutesOfDay(at: Date, tz: string = TIME_ZONE): number {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(at);
  return (
    Number(p.find((x) => x.type === "hour")?.value) * 60 + Number(p.find((x) => x.type === "minute")?.value)
  );
}

/** The instant at which the wall clock in `tz` shows `minutes` after midnight on `dateKey`. */
export function localToUtc(dateKey: string, minutes: number, tz: string = TIME_ZONE): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  const naive = Date.UTC(y, m - 1, d, 0, 0, 0) + minutes * 60_000;
  let guess = naive - offsetMs(new Date(naive), tz);
  guess = naive - offsetMs(new Date(guess), tz); // second pass settles offsets that change in between
  return new Date(guess);
}

export function addDays(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function weekdayOf(dateKey: string): WeekdayKey {
  const [y, m, d] = dateKey.split("-").map(Number);
  return WEEKDAY_KEYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** "HH:MM" → minutes since midnight. */
export function parseHm(hm: string): number {
  const [h, m] = hm.split(":").map(Number);
  return h * 60 + m;
}

/** [start, end) of a local day as instants. */
export function dayBounds(dateKey: string, tz: string = TIME_ZONE): { start: Date; end: Date } {
  return { start: localToUtc(dateKey, 0, tz), end: localToUtc(addDays(dateKey, 1), 0, tz) };
}

/** A real calendar day `YYYY-MM-DD` (2031-02-31 is not one, though Date.parse is lenient about it). */
export const isDateKey = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) &&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** The first day of the month containing `dateKey`, shifted by `n` months. */
export function addMonths(dateKey: string, n: number): string {
  const [y, m] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10);
}

export function daysInMonth(dateKey: string): number {
  const [y, m] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
