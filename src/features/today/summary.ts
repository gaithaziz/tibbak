import type { AppointmentView } from "@/features/appointments/service";

/** Waiting turns amber after this many minutes (docs/DOMAIN.md: clinic setting, default 15). */
export const DEFAULT_AMBER_MIN = 15;

export type TodayColumns = {
  /** قادمون: booked + confirmed */
  coming: AppointmentView[];
  /** ينتظرون: arrived */
  waiting: AppointmentView[];
  /** عند الطبيب: in session */
  withDoctor: AppointmentView[];
  /** للدفع: completed. Until billing exists every completed visit is listed here. */
  toPay: AppointmentView[];
};

export function waitingMinutes(arrivedAt: Date | null, now: Date): number {
  if (!arrivedAt) return 0;
  return Math.max(0, Math.floor((now.getTime() - arrivedAt.getTime()) / 60_000));
}

/** Splits today's appointments into the four flow columns and the numbers for the summary bar. */
export function buildToday(
  appointments: AppointmentView[],
  now: Date,
  amberMin = DEFAULT_AMBER_MIN,
  /** Patients who still owe money. When given, only their completed visits are «للدفع»; others are done. */
  unpaidPatientIds?: Set<string>,
) {
  const byStart = (a: AppointmentView, b: AppointmentView) => a.startsAt.getTime() - b.startsAt.getTime();
  const columns: TodayColumns = {
    coming: appointments.filter((a) => a.status === "booked" || a.status === "confirmed").sort(byStart),
    waiting: appointments
      .filter((a) => a.status === "arrived")
      .sort((a, b) => (a.arrivedAt?.getTime() ?? 0) - (b.arrivedAt?.getTime() ?? 0)),
    withDoctor: appointments.filter((a) => a.status === "in_session").sort(byStart),
    toPay: appointments
      .filter((a) => a.status === "completed" && (!unpaidPatientIds || unpaidPatientIds.has(a.patient.id)))
      .sort(byStart),
  };
  const noShow = appointments.filter((a) => a.status === "no_show").length;
  const waits = columns.waiting.map((a) => ({ id: a.id, minutes: waitingMinutes(a.arrivedAt, now) }));
  const longest = waits.reduce<{ id: string; minutes: number } | null>(
    (m, w) => (!m || w.minutes > m.minutes ? w : m),
    null,
  );
  return {
    columns,
    counts: {
      coming: columns.coming.length,
      waiting: columns.waiting.length,
      withDoctor: columns.withDoctor.length,
      done: appointments.filter((a) => a.status === "completed").length,
      noShow,
      total: appointments.length,
    },
    longestWait: longest ? { ...longest, amber: longest.minutes > amberMin } : null,
  };
}
