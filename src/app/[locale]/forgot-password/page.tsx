import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { LanguageSwitch } from "@/components/language-switch";
import { ForgotForm } from "@/features/auth/forgot-form";
import { ClinicMark } from "@/features/settings/clinic-mark";
import { UnknownClinic } from "@/features/auth/unknown-clinic";
import { brandStyle } from "@/lib/brand";
import { emailAvailable } from "@/server/email";
import { getCurrentClinic, getHostTarget } from "@/server/tenant";

export async function generateMetadata() {
  const t = await getTranslations("Auth.forgot");
  return { title: t("title"), robots: { index: false } };
}

export default function ForgotPasswordPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center bg-surface-3 px-4 py-10">
      <LanguageSwitch className="absolute end-4 top-4 inline-flex h-10 items-center px-2 text-[14px] text-ink-2 hover:text-ink" />
      <Suspense fallback={<div className="h-[300px] w-full max-w-sm" />}>
        <Card />
      </Suspense>
    </main>
  );
}

async function Card() {
  const target = await getHostTarget();
  if (target.kind === "admin" || !emailAvailable()) notFound();
  const clinic = await getCurrentClinic();
  if (!clinic) return <UnknownClinic />;
  const t = await getTranslations("Auth.forgot");
  const locale = await getLocale();
  const name = locale === "en" && clinic.nameEn ? clinic.nameEn : clinic.nameAr;
  return (
    <div
      className="w-full max-w-sm rounded-dialog border border-line bg-surface p-7"
      style={brandStyle(clinic.brandColor)}
    >
      <div className="mb-6 flex items-center gap-3">
        <ClinicMark slug={clinic.slug} logoKey={clinic.logoKey} nameAr={clinic.nameAr} size={40} />
        <div>
          <h1 className="text-[18px] font-semibold leading-tight">{t("title")}</h1>
          <p className="text-[14px] text-muted">{name}</p>
        </div>
      </div>
      <ForgotForm />
    </div>
  );
}
