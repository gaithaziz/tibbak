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
  const pendingSteps = steps.filter((s) => !s.done);
  return (
    <section
      aria-label={t("title")}
      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-card border border-line bg-surface px-5 py-3"
    >
      <h2 className="text-[15px] font-semibold">{t("title")}</h2>
      <span className="num text-[14px] text-muted">
        {t("done", { done: formatNumber(done, locale), total: formatNumber(steps.length, locale) })}
      </span>
      <Link
        href="/settings/setup"
        className="inline-flex min-h-9 items-center rounded-button bg-brand px-3 text-[14px] font-medium text-white hover:bg-brand-hover"
      >
        {t("start")}
      </Link>
      <ul className="flex flex-wrap items-center gap-2">
        {pendingSteps.map((s) => (
          <li key={s.key}>
            <Link
              href={s.href}
              className="inline-flex min-h-9 items-center rounded-button border border-line-strong px-3 text-[14px] font-medium hover:bg-surface-2"
            >
              {t(`steps.${s.key}`)}
            </Link>
          </li>
        ))}
      </ul>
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
    </section>
  );
}
