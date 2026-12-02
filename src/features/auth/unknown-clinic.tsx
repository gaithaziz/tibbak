import { getTranslations } from "next-intl/server";
import { getEnv } from "@/server/env";

/**
 * A clinic address nobody owns (a mistyped code). "Home" on that address would only show this again,
 * so the way out is a link to the root address, where the clinic-code box is.
 */
export async function UnknownClinic({ embedded = false }: { embedded?: boolean } = {}) {
  const t = await getTranslations("Errors.noClinic");
  const protocol = process.env.NODE_ENV === "production" ? "https" : "http";
  const root = `${protocol}://${getEnv().APP_BASE_DOMAIN}/`;
  return (
    <div
      className={`mx-auto flex w-full max-w-md flex-col items-center justify-center px-6 text-center ${embedded ? "py-6" : "min-h-screen"}`}
    >
      <h1 className="text-[22px] font-semibold">{t("title")}</h1>
      <p className="mt-2 text-muted">{t("body")}</p>
      <a
        href={root}
        className="mt-6 inline-flex min-h-11 items-center rounded-button bg-brand px-5 font-medium text-white hover:bg-brand-hover"
      >
        {t("root")}
      </a>
    </div>
  );
}
