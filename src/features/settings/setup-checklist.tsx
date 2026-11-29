"use client";

import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@/i18n/routing";
import { formatNumber } from "@/lib/format";
import { useTransition } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { dismissSetupAction } from "./clinic-actions";

export function SetupChecklist({ steps }: { steps: { key: string; done: boolean; href: string }[] }) {
  const t = useTranslations("Settings.setup");
  const router = useRouter();
  const [pending, start] = useTransition();
  const locale = useLocale() as Locale;
  const done = steps.filter((s) => s.done).length;
  return (
    <section aria-label={t("title")} className="rounded-card border border-line bg-surface">
      <header className="flex items-center gap-3 border-b border-line-soft px-5 py-3">
        <h2 className="text-[16px] font-semibold">{t("title")}</h2>
        <span className="num text-[14px] text-muted">
          {t("done", { done: formatNumber(done, locale), total: formatNumber(steps.length, locale) })}
        </span>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              await dismissSetupAction();
              router.refresh();
            })
          }
          className="ms-auto text-[14px] text-muted hover:underline"
        >
          {t("dismiss")}
        </button>
      </header>
      <ul className="grid sm:grid-cols-2 lg:grid-cols-5">
        {steps.map((s) => (
          <li key={s.key}>
            <Link href={s.href} className="flex min-h-12 items-center gap-3 px-5 py-3 hover:bg-surface-2">
              <span
                aria-hidden
                className={`inline-flex size-5 items-center justify-center rounded-full border text-[12px] ${s.done ? "border-brand bg-brand text-white" : "border-line-strong"}`}
              >
                {s.done ? "✓" : ""}
              </span>
              <span className={s.done ? "text-muted line-through" : "font-medium"}>
                {t(`steps.${s.key}`)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
