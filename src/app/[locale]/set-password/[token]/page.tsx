import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { LanguageSwitch } from "@/components/language-switch";
import { SetPasswordForm } from "@/features/auth/set-password-form";
import { PASSWORD_KINDS, peekToken } from "@/features/auth/tokens";
import { ClinicMark } from "@/features/settings/clinic-mark";
import { UnknownClinic } from "@/features/auth/unknown-clinic";
import { Link } from "@/i18n/navigation";
import { brandStyle } from "@/lib/brand";
import { db } from "@/server/db";
import { getCurrentClinic, getHostTarget } from "@/server/tenant";

export async function generateMetadata() {
  const t = await getTranslations("Auth.setPassword");
  return { title: t("resetTitle"), robots: { index: false } };
}

export default function SetPasswordPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <main className="relative flex min-h-screen items-center justify-center bg-surface-3 px-4 py-10">
      <LanguageSwitch className="absolute end-4 top-4 inline-flex h-10 items-center px-2 text-[14px] text-ink-2 hover:text-ink" />
      <Suspense fallback={<div className="h-[360px] w-full max-w-sm" />}>
        <Card params={params} />
      </Suspense>
    </main>
  );
}

async function Card({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if ((await getHostTarget()).kind === "admin") notFound();
  const clinic = await getCurrentClinic();
  if (!clinic) return <UnknownClinic />;
  const t = await getTranslations("Auth.setPassword");
  const locale = await getLocale();
  // Only a link issued for THIS clinic's address opens here.
  const live = await peekToken(db(), token, PASSWORD_KINDS);
  const valid = live && live.clinicId === clinic.id ? live : null;
  const name = locale === "en" && clinic.nameEn ? clinic.nameEn : clinic.nameAr;
  return (
    <div
      className="w-full max-w-sm rounded-dialog border border-line bg-surface p-7"
      style={brandStyle(clinic.brandColor)}
    >
      <div className="mb-6 flex items-center gap-3">
        <ClinicMark slug={clinic.slug} logoKey={clinic.logoKey} nameAr={clinic.nameAr} size={40} />
        <div>
          <h1 className="text-[18px] font-semibold leading-tight">
            {valid ? t(valid.kind === "invite" ? "inviteTitle" : "resetTitle") : t("expiredTitle")}
          </h1>
          <p className="text-[14px] text-muted">{name}</p>
        </div>
      </div>
      {valid ? (
        <SetPasswordForm token={token} kind={valid.kind} />
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-ink-2">{t("expired")}</p>
          <Link href="/login" className="text-[14px] font-medium text-brand">
            {t("signIn")}
          </Link>
        </div>
      )}
    </div>
  );
}
