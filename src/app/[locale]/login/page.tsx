import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense, type CSSProperties } from "react";
import { LoginForm } from "@/features/auth/login-form";
import { getCurrentClinic } from "@/server/tenant";

export async function generateMetadata() {
  const t = await getTranslations("Login");
  return { title: t("title") };
}

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-surface-3 px-4 py-10">
      <Suspense fallback={<div className="h-[360px] w-full max-w-sm" />}>
        <ClinicLogin />
      </Suspense>
    </main>
  );
}

/** The form only renders for a real clinic; unknown subdomains get "not found". */
async function ClinicLogin() {
  const clinic = await getCurrentClinic();
  if (!clinic) notFound();
  const t = await getTranslations("Login");
  const locale = await getLocale();
  const name = locale === "en" && clinic.nameEn ? clinic.nameEn : clinic.nameAr;

  return (
    <div
      className="w-full max-w-sm rounded-dialog border border-line bg-surface p-7"
      style={{ "--brand": clinic.brandColor } as CSSProperties}
    >
      <div className="mb-6 flex items-center gap-3">
        <span className="inline-flex size-10 items-center justify-center rounded-button bg-brand text-lg font-semibold text-white">
          {clinic.nameAr.replace(/^عيادة\s+/, "").charAt(0)}
        </span>
        <div>
          <h1 className="text-[17px] font-semibold leading-tight">{name}</h1>
          <p className="text-[13px] text-muted">{t("subtitle")}</p>
        </div>
      </div>
      <LoginForm />
    </div>
  );
}
