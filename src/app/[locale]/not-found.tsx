import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

/** A wrong or expired link (a patient's booking link, an old patient id). Translated, no technical detail. */
export default async function NotFound() {
  const t = await getTranslations("Errors.notFound");
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center px-6 text-center">
      <h1 className="text-[22px] font-semibold">{t("title")}</h1>
      <p className="mt-2 text-muted">{t("body")}</p>
      <Link
        href="/"
        className="mt-6 inline-flex min-h-11 items-center rounded-button border border-line-strong px-5 font-medium hover:bg-surface-2"
      >
        {t("home")}
      </Link>
    </main>
  );
}
