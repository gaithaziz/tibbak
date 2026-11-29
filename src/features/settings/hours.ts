import { z } from "zod";

/** Weekdays in the order the clinic week starts (Saturday), keys as stored in branches.working_hours. */
export const WEEKDAYS = ["sat", "sun", "mon", "tue", "wed", "thu", "fri"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "timeInvalid");
const range = z.tuple([time, time]);

export const workingHoursSchema = z
  .object(Object.fromEntries(WEEKDAYS.map((d) => [d, z.array(range).max(2, "tooManyRanges").default([])])))
  .superRefine((hours, ctx) => {
    for (const day of WEEKDAYS) {
      const ranges = (hours as Record<Weekday, [string, string][]>)[day];
      for (const [i, [start, end]] of ranges.entries()) {
        if (end <= start) ctx.addIssue({ code: "custom", message: "endBeforeStart", path: [day, i] });
        if (i > 0 && start < ranges[i - 1][1])
          ctx.addIssue({ code: "custom", message: "overlap", path: [day, i] });
      }
    }
  });

export type WorkingHours = Record<Weekday, [string, string][]>;

/** Fills missing weekdays so the editor always has seven rows. */
export function normalizeHours(raw: Record<string, [string, string][]> | null | undefined): WorkingHours {
  return Object.fromEntries(WEEKDAYS.map((d) => [d, raw?.[d] ?? []])) as WorkingHours;
}

/** Days with no ranges are closed; they are omitted when stored. */
export function compactHours(hours: WorkingHours): Record<string, [string, string][]> {
  return Object.fromEntries(WEEKDAYS.filter((d) => hours[d].length > 0).map((d) => [d, hours[d]]));
}
