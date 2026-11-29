import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { formatDate, formatNumber } from "@/lib/format";
import { SellPackage } from "./sell-package";
import type { PackageView } from "./service";

/** The patient panel's packages block: progress per package, and (for those who collect payments) selling a new one. */
export async function PackagesSection({
  patientId,
  packages,
  services,
  canSell,
  locale,
}: {
  patientId: string;
  packages: PackageView[];
  services: { id: string; name: string; priceFils: number }[];
  canSell: boolean;
  locale: Locale;
}) {
  const t = await getTranslations("Packages");
  return (
    <section aria-label={t("title")} className="border-b border-line px-6 py-4">
      <h3 className="text-[14px] font-semibold text-muted">{t("title")}</h3>
      {packages.length === 0 ? (
        <p className="mt-1.5 text-muted">{t("none")}</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-3">
          {packages.map((p) => {
            const left = p.sessionsTotal - p.sessionsUsed;
            const inactive = p.cancelled || p.expired || left === 0;
            return (
              <li key={p.id} className={inactive ? "text-faint" : ""}>
                <p className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-medium">{p.serviceName}</span>
                  <span className="num text-[14px]">
                    {t("progress", {
                      used: formatNumber(p.sessionsUsed, locale),
                      total: formatNumber(p.sessionsTotal, locale),
                    })}
                  </span>
                  {p.expired && <span className="text-[13px] text-red-text-2">{t("expired")}</span>}
                  {!p.expired && left === 0 && (
                    <span className="text-[13px] text-muted">{t("finished")}</span>
                  )}
                </p>
                <div
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={p.sessionsTotal}
                  aria-valuenow={p.sessionsUsed}
                  className="mt-1 flex h-2 gap-0.5"
                >
                  {Array.from({ length: Math.min(p.sessionsTotal, 24) }, (_, i) => (
                    <span
                      key={i}
                      className={`flex-1 rounded-chip ${i < p.sessionsUsed ? "bg-brand" : "bg-surface-2"}`}
                    />
                  ))}
                </div>
                {p.expiresOn && !p.expired && (
                  <p className="num mt-1 text-[13px] text-muted">
                    {t("validUntil", { date: formatDate(new Date(`${p.expiresOn}T12:00:00Z`), locale) })}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {canSell && services.length > 0 && <SellPackage patientId={patientId} services={services} />}
    </section>
  );
}
