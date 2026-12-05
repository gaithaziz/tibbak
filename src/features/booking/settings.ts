import { z } from "zod";

/** The clinic's online-booking rules, stored in `clinics.settings.booking` (docs/DOMAIN.md › Booking rules). */
export type BookingSettings = {
  enabled: boolean;
  /** How soon before a slot it stops being offered. */
  minNoticeMin: number;
  /** How many days ahead patients can book. */
  horizonDays: number;
  /** Free time kept around every appointment. */
  bufferMin: number;
  /** Online bookings wait for reception's approval (the default); off = confirmed at once. */
  requireApproval: boolean;
  /** Service prices appear on the public booking and manage pages; off = the server never sends them. */
  showPrices: boolean;
  /** Which practitioners can be booked online; null = all of them. */
  practitionerIds: string[] | null;
};

export const DEFAULT_BOOKING: BookingSettings = {
  enabled: false,
  minNoticeMin: 120,
  horizonDays: 30,
  bufferMin: 0,
  requireApproval: true,
  showPrices: true,
  practitionerIds: null,
};

const int = (v: unknown, lo: number, hi: number, fallback: number) =>
  typeof v === "number" && Number.isInteger(v) ? Math.min(hi, Math.max(lo, v)) : fallback;

/** Reads the stored jsonb leniently: anything missing or out of range falls back to the default. */
export function bookingSettings(settings: unknown): BookingSettings {
  const raw = ((settings as { booking?: Record<string, unknown> } | null)?.booking ?? {}) as Record<
    string,
    unknown
  >;
  return {
    enabled: raw.enabled === true,
    minNoticeMin: int(raw.minNoticeMin, 0, 7 * 24 * 60, DEFAULT_BOOKING.minNoticeMin),
    horizonDays: int(raw.horizonDays, 1, 90, DEFAULT_BOOKING.horizonDays),
    bufferMin: int(raw.bufferMin, 0, 120, DEFAULT_BOOKING.bufferMin),
    requireApproval: raw.requireApproval === false ? false : true,
    showPrices: raw.showPrices === false ? false : true,
    practitionerIds:
      Array.isArray(raw.practitionerIds) && raw.practitionerIds.every((x) => typeof x === "string")
        ? (raw.practitionerIds as string[])
        : null,
  };
}

export const bookingSettingsSchema = z.object({
  enabled: z.boolean(),
  minNoticeMin: z
    .number()
    .int()
    .min(0)
    .max(7 * 24 * 60),
  horizonDays: z.number().int().min(1).max(90),
  bufferMin: z.number().int().min(0).max(120),
  requireApproval: z.boolean(),
  showPrices: z.boolean(),
  practitionerIds: z.array(z.uuid()).nullable(),
});
