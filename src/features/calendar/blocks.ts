import { addDays, dateKeyOf, localToUtc, weekdayOf } from "@/lib/tz";

export type BlockRule = {
  id: string;
  practitionerId: string | null;
  kind: "once" | "weekly";
  reason: string;
  startsAt: Date | null;
  endsAt: Date | null;
  weekday: string | null;
  fromMin: number | null;
  toMin: number | null;
  activeFrom: string | null;
  activeUntil: string | null;
};

/** One concrete stretch of blocked time. `practitionerId` null = the whole clinic. */
export type BlockedInterval = {
  blockId: string;
  practitionerId: string | null;
  start: Date;
  end: Date;
  reason: string;
};

const atMinute = (day: string, min: number) =>
  min >= 1440 ? localToUtc(addDays(day, 1), 0) : localToUtc(day, min);

/** Turns rules into the concrete intervals that touch [from, to). Weekly rules repeat on their weekday between their dates. */
export function expandBlocks(rules: BlockRule[], from: Date, to: Date): BlockedInterval[] {
  const out: BlockedInterval[] = [];
  const firstDay = addDays(dateKeyOf(from), -1);
  const lastDay = addDays(dateKeyOf(to), 1);
  for (const r of rules) {
    if (r.kind === "once" && r.startsAt && r.endsAt) {
      if (r.startsAt < to && r.endsAt > from)
        out.push({
          blockId: r.id,
          practitionerId: r.practitionerId,
          start: r.startsAt,
          end: r.endsAt,
          reason: r.reason,
        });
      continue;
    }
    if (r.kind !== "weekly" || r.weekday === null || r.fromMin === null || r.toMin === null) continue;
    for (let day = firstDay; day <= lastDay; day = addDays(day, 1)) {
      if (weekdayOf(day) !== r.weekday) continue;
      if (r.activeFrom && day < r.activeFrom) continue;
      if (r.activeUntil && day > r.activeUntil) continue;
      const start = atMinute(day, r.fromMin);
      const end = atMinute(day, r.toMin);
      if (start < to && end > from)
        out.push({ blockId: r.id, practitionerId: r.practitionerId, start, end, reason: r.reason });
    }
  }
  return out;
}

/** The reason this practitioner can't be booked in [start, end), or null when nothing blocks it. */
export function blockedReason(
  intervals: BlockedInterval[],
  practitionerId: string,
  start: Date,
  end: Date,
): string | null {
  const hit = intervals.find(
    (b) =>
      (b.practitionerId === null || b.practitionerId === practitionerId) && b.start < end && b.end > start,
  );
  return hit ? hit.reason : null;
}

/** The blocks that touch one local day, in time order. */
export function blocksOnDay(intervals: BlockedInterval[], dayKey: string): BlockedInterval[] {
  const start = localToUtc(dayKey, 0);
  const end = localToUtc(addDays(dayKey, 1), 0);
  return intervals
    .filter((b) => b.start < end && b.end > start)
    .sort((x, y) => x.start.getTime() - y.start.getTime());
}
