import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { formatNumber } from "@/lib/format";
import { MiniChart } from "./mini-chart";
import { currentChart, type ChartEntry } from "./state";

/** The patient panel's specialty block for dental clinics: a mini tooth chart and the next planned treatment. */
export async function DentalSummary({
  entries,
  next,
  locale,
}: {
  entries: ChartEntry[];
  next: { description: string; tooth: string | null } | null;
  locale: Locale;
}) {
  const t = await getTranslations("Dental");
  return (
    <section aria-label={t("summary")} className="flex flex-col gap-2 border-b border-line px-6 py-4">
      <h3 className="text-[14px] font-semibold text-muted">{t("summary")}</h3>
      <MiniChart chart={currentChart(entries)} />
      {next && (
        <p className="text-[14px]">
          <span className="text-muted">{t("nextPlanned")}: </span>
          {next.description}
          {next.tooth && <span className="num"> · {formatNumber(Number(next.tooth), locale)}</span>}
        </p>
      )}
    </section>
  );
}
