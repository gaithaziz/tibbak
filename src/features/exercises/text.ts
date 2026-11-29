import { formatNumber } from "@/lib/format";
import type { AssignmentView } from "./service";

/** The dose as one Arabic line: «٣ مجموعات × ١٠ تكرارات · ثبات ٥ ث · ٢ مرات يوميًا · ٥ أيام أسبوعيًا». */
export function doseLine(
  d: Pick<AssignmentView, "sets" | "reps" | "holdSeconds" | "timesPerDay" | "daysPerWeek">,
): string {
  const n = (v: number) => formatNumber(v, "ar");
  const parts: string[] = [];
  if (d.sets && d.reps) parts.push(`${n(d.sets)} مجموعات × ${n(d.reps)} تكرارًا`);
  else if (d.reps) parts.push(`${n(d.reps)} تكرارًا`);
  else if (d.sets) parts.push(`${n(d.sets)} مجموعات`);
  if (d.holdSeconds) parts.push(`ثبات ${n(d.holdSeconds)} ث`);
  if (d.timesPerDay) parts.push(`${n(d.timesPerDay)} مرات يوميًا`);
  if (d.daysPerWeek) parts.push(`${n(d.daysPerWeek)} أيام أسبوعيًا`);
  return parts.join(" · ");
}

/** The WhatsApp message with the patient's current programme (stopped exercises are left out). */
export function programmeText(clinicName: string, items: AssignmentView[]): string {
  const lines = items.map((x, i) => {
    const dose = doseLine(x);
    return [
      `${formatNumber(i + 1, "ar")}. ${x.name}`,
      dose && `   ${dose}`,
      `   ${x.instructions}`,
      x.note && `   ملاحظة: ${x.note}`,
    ]
      .filter(Boolean)
      .join("\n");
  });
  return [
    `برنامج التمارين المنزلية — ${clinicName}`,
    "",
    ...lines,
    "",
    "توقف عن التمرين إن زاد الألم وراجع المعالج.",
  ].join("\n");
}
