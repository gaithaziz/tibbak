import { getTranslations } from "next-intl/server";
import { PERMANENT_LOWER, PERMANENT_UPPER } from "./fdi";
import type { ToothView } from "./state";
import { headline } from "./state";
import { toothClass } from "./tooth-style";

/** A compact, read-only chart for the patient panel (permanent teeth; patient's right on the viewer's left). */
export async function MiniChart({ chart }: { chart: Map<number, ToothView> }) {
  const t = await getTranslations("Dental");
  const row = (teeth: readonly number[]) => (
    <div className="flex gap-px">
      {teeth.map((n) => (
        <span
          key={n}
          title={String(n)}
          className={`h-4 flex-1 rounded-[3px] border ${toothClass(headline(chart.get(n)))}`}
        />
      ))}
    </div>
  );
  return (
    <div role="img" aria-label={t("chartLabel")} dir="ltr" className="flex flex-col gap-1">
      {row(PERMANENT_UPPER)}
      {row(PERMANENT_LOWER)}
    </div>
  );
}
