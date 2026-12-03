import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { formatNumber } from "@/lib/format";
import type { PlanUsage, Usage } from "./usage";

const GB = 1024 ** 3;

/** Usage against each limit, as a label, a figure and a thin bar (amber at 90% and over). */
export async function PlanUsageList({ usage, locale }: { usage: PlanUsage; locale: Locale }) {
  const t = await getTranslations("Plans.usage");
  const n = (x: number) => formatNumber(x, locale);
  const gb = (bytes: number) =>
    new Intl.NumberFormat(locale === "ar" ? "ar-JO-u-nu-arab" : "en", { maximumFractionDigits: 1 }).format(
      bytes / GB,
    );
  const rows: { key: "practitioners" | "branches" | "storage"; u: Usage; show: (x: number) => string }[] = [
    { key: "practitioners", u: usage.practitioners, show: n },
    { key: "branches", u: usage.branches, show: n },
    { key: "storage", u: usage.storage, show: (x) => t("gb", { n: gb(x) }) },
  ];
  return (
    <ul className="flex flex-col gap-4">
      {rows.map(({ key, u, show }) => {
        const pct = u.limit ? Math.min(100, Math.round((u.used / u.limit) * 100)) : 0;
        // A one-branch plan is always "full"; that's the plan, not a warning.
        const near = u.limit !== null && u.limit > 1 && u.used >= u.limit * 0.9;
        return (
          <li key={key}>
            <div className="flex items-baseline justify-between gap-4 text-[14px]">
              <span className="text-ink-2">{t(key)}</span>
              <span className={`num ${near ? "text-amber-text" : ""}`}>
                {u.limit === null
                  ? t("noCap", { used: show(u.used) })
                  : t("of", { used: show(u.used), limit: show(u.limit) })}
              </span>
            </div>
            {u.limit !== null && (
              <div className="mt-1.5 h-1.5 rounded-full bg-surface-2" aria-hidden>
                <div
                  className={`h-full rounded-full ${near ? "bg-amber-fill" : "bg-brand"}`}
                  style={{ width: `${Math.max(pct, u.used > 0 ? 2 : 0)}%` }}
                />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
