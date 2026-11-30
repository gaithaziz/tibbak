"use client";

import { useTranslations } from "next-intl";

/** Any unexpected failure in a page: a calm message and a retry. The exception itself is never shown. */
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations("Errors.generic");
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center px-6 text-center">
      <h1 className="text-[22px] font-semibold">{t("title")}</h1>
      <p className="mt-2 text-muted">{t("body")}</p>
      <button
        type="button"
        onClick={reset}
        className="mt-6 inline-flex min-h-11 items-center rounded-button bg-brand px-5 font-medium text-white hover:bg-brand-hover"
      >
        {t("retry")}
      </button>
    </main>
  );
}
