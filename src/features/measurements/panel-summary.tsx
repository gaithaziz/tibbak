import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { formatDate } from "@/lib/format";
import { getMeasurement } from "./catalog";
import type { Point } from "./service";

/** The panel's specialty block for packs whose key figure is one tracked measurement (latest value and change). */
export async function MeasurementSummary({
  measureKey,
  trend,
  locale,
}: {
  measureKey: string;
  trend: { first: Point; last: Point; count: number } | null;
  locale: Locale;
}) {
  const def = getMeasurement(measureKey);
  const t = await getTranslations("Progress");
  if (!def) return null;
  const fmt = (n: number) =>
    new Intl.NumberFormat(locale === "ar" ? "ar-JO" : "en", { maximumFractionDigits: 1 }).format(n);
  const delta = trend && trend.count > 1 ? trend.last.value - trend.first.value : null;
  const better = delta !== null && delta !== 0 ? (def.lowerIsBetter ? delta < 0 : delta > 0) : null;
  return (
    <section
      aria-label={locale === "en" ? def.labelEn : def.labelAr}
      className="border-b border-line px-6 py-4"
    >
      <h3 className="text-[14px] font-semibold text-muted">{locale === "en" ? def.labelEn : def.labelAr}</h3>
      {trend ? (
        <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
          <span className="num text-[22px] font-semibold">{fmt(trend.last.value)}</span>
          <span className="text-[14px] text-muted">{def.unit}</span>
          {delta !== null && delta !== 0 && (
            <span className={`num text-[14px] ${better ? "text-good-text" : "text-amber-text"}`}>
              {delta > 0 ? "+" : "−"}
              {fmt(Math.abs(delta))}
            </span>
          )}
          <span className="num basis-full text-[13px] text-muted">
            {formatDate(new Date(`${trend.last.date}T12:00:00Z`), locale)}
          </span>
        </p>
      ) : (
        <p className="mt-1.5 text-muted">{t("noReadings")}</p>
      )}
    </section>
  );
}
