import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { formatDate, formatMoney, formatPhone, formatTime } from "@/lib/format";

// Temporary page to check fonts, RTL and tokens. Replaced by the Today screen.
const SAMPLE_AT = new Date("2026-11-28T07:30:00Z"); // 10:30 in Amman

export default async function HomePage() {
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("Home");
  const tApp = await getTranslations("App");
  const tNav = await getTranslations("Nav");

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex flex-wrap items-center gap-5 border-b border-line px-8 py-3.5">
        <div className="flex items-center gap-2.5 text-[15px] font-semibold">
          <span className="inline-flex size-[30px] items-center justify-center rounded-control bg-brand text-white">
            ط
          </span>
          {tApp("name")}
        </div>
        <nav aria-label={tApp("tagline")} className="flex gap-1">
          <span className="rounded-control bg-surface-2 px-3 py-1.5 font-medium">{tNav("today")}</span>
          <span className="px-3 py-1.5 text-muted">{tNav("calendar")}</span>
          <span className="px-3 py-1.5 text-muted">{tNav("patients")}</span>
          <span className="px-3 py-1.5 text-muted">{tNav("cashbox")}</span>
        </nav>
        <div className="flex-1" />
        <button
          type="button"
          className="rounded-button bg-brand px-4 py-2 font-medium text-white hover:bg-brand-hover"
        >
          {t("newAppointment")}
        </button>
      </header>

      <main className="mx-auto w-full max-w-3xl px-8 py-10">
        <h1 className="text-[22px] font-semibold">{t("title")}</h1>
        <p className="mt-1 text-muted">{t("body")}</p>

        <dl className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-card border border-line px-4 py-3.5">
            <dt className="text-[13px] text-muted">{t("sampleDate")}</dt>
            <dd className="num text-2xl font-semibold">
              {formatDate(SAMPLE_AT, locale)} · {formatTime(SAMPLE_AT, locale)}
            </dd>
          </div>
          <div className="rounded-card border border-line px-4 py-3.5">
            <dt className="text-[13px] text-muted">{t("sampleMoney")}</dt>
            <dd className="num text-2xl font-semibold">{formatMoney(4_250_000, locale)}</dd>
          </div>
          <div className="rounded-card border border-line px-4 py-3.5">
            <dt className="text-[13px] text-muted">{t("samplePhone")}</dt>
            <dd className="num text-2xl font-semibold" dir="ltr">
              {formatPhone("+962791234567")}
            </dd>
          </div>
        </dl>
      </main>
    </div>
  );
}
