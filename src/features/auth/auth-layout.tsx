import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { BrandMark, BrandWordmark } from "@/components/brand";
import { LanguageSwitch } from "@/components/language-switch";
import { formatTime } from "@/lib/format";
import type { Locale } from "@/i18n/routing";

/**
 * The frame of the sign-in pages (clinic and admin): the form on the start side, and on the end side a TebbDesk-coloured
 * panel that says what the product is for and shows a day's schedule the way staff will see it. On phones only the form
 * shows. The panel is TebbDesk's own identity, so it uses --tebb, never a clinic's colour.
 */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-screen bg-surface lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="flex min-h-screen flex-col px-6 py-6 sm:px-12 lg:py-8">
        <header className="flex items-center justify-between">
          <BrandWordmark height={36} />
          <LanguageSwitch className="inline-flex h-10 items-center px-2 text-[14px] text-ink-2 hover:text-ink" />
        </header>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[400px]">{children}</div>
        </div>
      </section>
      <AuthPanel />
    </main>
  );
}

// Sample times as UTC instants (Amman is UTC+3 all year), so they show in the screen's own digits like real ones do.
const ROWS = [
  { key: "r1", at: Date.UTC(2026, 0, 1, 6, 0), status: "done" },
  { key: "r2", at: Date.UTC(2026, 0, 1, 6, 30), status: "inSession" },
  { key: "r3", at: Date.UTC(2026, 0, 1, 7, 15), status: "waiting" },
  { key: "r4", at: Date.UTC(2026, 0, 1, 8, 0), status: "upcoming" },
] as const;

const DOT: Record<(typeof ROWS)[number]["status"], string> = {
  done: "bg-done",
  inSession: "bg-brand",
  waiting: "bg-amber-fill",
  upcoming: "bg-line-strong",
};

async function AuthPanel() {
  const t = await getTranslations("Login.panel");
  const locale = (await getLocale()) as Locale;
  return (
    <aside className="relative hidden overflow-hidden bg-tebb text-white lg:flex lg:flex-col lg:justify-between lg:gap-12 lg:px-14 lg:py-14">
      {/* The folder mark, large and faint, running off the bottom corner: the one decorative idea, and it is the logo. */}
      <BrandMark
        height={420}
        className="pointer-events-none absolute -bottom-24 -end-20 opacity-[0.07] brightness-0 invert"
      />
      <div className="relative max-w-[460px]">
        <h2 className="text-[30px] font-medium leading-[1.4]">{t("title")}</h2>
        <p className="mt-4 text-[16px] leading-[1.8] text-white/70">{t("body")}</p>
      </div>
      <div className="relative w-full max-w-[460px] rounded-dialog bg-surface p-5 text-ink shadow-[0_1px_0_0_rgb(255_255_255/0.4)_inset]">
        <div className="flex items-baseline justify-between">
          <p className="text-[15px] font-medium">{t("previewTitle")}</p>
          <p className="text-[13px] text-muted">{t("previewCount")}</p>
        </div>
        <ul className="mt-4 divide-y divide-line-soft">
          {ROWS.map((r) => (
            <li key={r.key} className="flex items-center gap-4 py-3">
              <span className="num w-12 shrink-0 text-[14px] text-ink-2">
                {formatTime(new Date(r.at), locale)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium">{t(`rows.${r.key}.name`)}</span>
                <span className="block truncate text-[13px] text-muted">{t(`rows.${r.key}.service`)}</span>
              </span>
              <span className="flex items-center gap-2 text-[13px] text-ink-2">
                <span aria-hidden className={`size-2 rounded-full ${DOT[r.status]}`} />
                {t(`status.${r.status}`)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
