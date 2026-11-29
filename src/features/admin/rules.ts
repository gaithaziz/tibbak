import { randomInt } from "node:crypto";
import type { ClinicStatus, Plan } from "@/server/db/schema";
import { storageLimitBytes } from "@/features/clinical/quota";
import { addDays, addMonths, dateKeyOf, daysInMonth, localToUtc } from "@/lib/tz";

/** Days after the paid period ends: past_due (grace, banner) → read_only → suspended (PLAN §8). */
export const GRACE_DAYS = 7;
export const READ_ONLY_DAYS = 30;
export const TRIAL_DAYS = 30;
const DAY_MS = 86_400_000;

type Lifecycle = { status: ClinicStatus; trialEndsAt: Date | null; paidUntil: Date | null };

/** When the clinic's current access ends: the paid period, or the trial when nothing was paid yet. */
export function coverageEnd(c: Pick<Lifecycle, "trialEndsAt" | "paidUntil">): Date | null {
  return c.paidUntil ?? c.trialEndsAt;
}

/**
 * The status a clinic should have on `now`, from its dates alone: it only ever moves down once coverage has
 * run out. Never archives (that's manual, after the
 * legal retention period) and never moves a suspended clinic back without a payment.
 */
export function lifecycleStatus(c: Lifecycle, now: Date): ClinicStatus {
  if (c.status === "archived") return "archived";
  const end = coverageEnd(c);
  if (!end) return c.status;
  // Inside the covered period nothing changes by date: a payment (or an admin) is what moves a clinic up,
  // and a manual status such as read_only must survive the nightly pass.
  if (now <= end) return c.status;
  const overdueDays = (now.getTime() - end.getTime()) / DAY_MS;
  const target: ClinicStatus =
    overdueDays <= GRACE_DAYS ? "past_due" : overdueDays <= READ_ONLY_DAYS ? "read_only" : "suspended";
  // Only ever move forward on the way down; payments are what bring a clinic back.
  const order: ClinicStatus[] = ["trial", "active", "past_due", "read_only", "suspended"];
  return order.indexOf(target) > order.indexOf(c.status) ? target : c.status;
}

/**
 * The period a payment covers: from the day after the current coverage (or today, if that's later) for
 * `months` months. Dates are Amman calendar days; `paidUntil` becomes the end of the last day.
 */
export function paymentPeriod(c: Pick<Lifecycle, "trialEndsAt" | "paidUntil">, months: number, now: Date) {
  const today = dateKeyOf(now);
  // paidUntil is midnight (Amman) after the last paid day, so it is also the first day of the next period.
  const next = c.paidUntil ? dateKeyOf(c.paidUntil) : null;
  const start = next && next > today ? next : today;
  // Same day of the month, `months` later, clamped to the month's end (31 Jan + 1 month → 28/29 Feb).
  const [y, m, d] = start.split("-").map(Number);
  const target = addMonths(`${y}-${String(m).padStart(2, "0")}-01`, months);
  const sameDay = addDays(target, Math.min(d, daysInMonth(target)) - 1);
  const periodEnd = addDays(sameDay, -1);
  return { periodStart: start, periodEnd, paidUntil: localToUtc(sameDay, 0) };
}

/** Practitioner seats: the plan's seats plus any bought (DOMAIN › Plans). `null` = no cap (custom). */
export function practitionerLimit(plan: Plan, extra: number): number | null {
  if (plan === "basic") return 3 + extra;
  if (plan === "pro") return 8 + extra;
  return null;
}

/** Storage cap in bytes: an explicit override wins over the plan's. */
export function storageLimit(plan: Plan, overrideGb: number | null): number | null {
  return overrideGb !== null ? overrideGb * 1024 ** 3 : storageLimitBytes(plan);
}

/** Suggested amount in fils (tax included, PLAN §10): yearly = 10 × monthly; +5 JD per extra practitioner per month. */
export function suggestedAmountFils(plan: Plan, months: number, extraPractitioners: number): number | null {
  const monthly = plan === "basic" ? 20_000 : plan === "pro" ? 39_000 : null;
  if (monthly === null) return null;
  const base = months % 12 === 0 ? (months / 12) * monthly * 10 : months * monthly;
  return base + months * extraPractitioners * 5_000;
}

const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** A one-time password to read out or hand over: 12 characters, no look-alikes (0/O, 1/l/I). */
export function generateOneTimePassword(length = 12): string {
  return Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
}

export { TRIAL_DAYS as DEFAULT_TRIAL_DAYS };
