import { getTranslations } from "next-intl/server";

export async function generateMetadata() {
  const t = await getTranslations("Offline");
  return { title: t("title") };
}

/** Shown by the service worker when there is no connection. Static, with no data of any kind. */
export default async function OfflinePage() {
  const t = await getTranslations("Offline");
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center px-6 text-center">
      <h1 className="text-[22px] font-semibold">{t("title")}</h1>
      <p className="mt-2 text-muted">{t("body")}</p>
    </main>
  );
}
