import { AuthLayout } from "@/features/auth/auth-layout";
import { ClinicMark } from "@/features/settings/clinic-mark";
import { brandStyle } from "@/lib/brand";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense, type CSSProperties } from "react";
import { LoginForm } from "@/features/auth/login-form";
import { UnknownClinic } from "@/features/auth/unknown-clinic";
import { emailAvailable } from "@/server/email";
import { getCurrentClinic, getHostTarget } from "@/server/tenant";

export async function generateMetadata() {
  const t = await getTranslations("Login");
  return { title: t("title") };
}

export default function LoginPage() {
  return (
    <AuthLayout>
      <Suspense fallback={<div className="h-[360px] w-full" />}>
        <ClinicLogin />
      </Suspense>
    </AuthLayout>
  );
}

/** The form only renders for a real clinic; unknown subdomains get "not found". */
async function ClinicLogin() {
  if ((await getHostTarget()).kind === "admin") return <AdminLogin />;
  const clinic = await getCurrentClinic();
  if (!clinic) return <UnknownClinic embedded />;
  const t = await getTranslations("Login");
  const locale = await getLocale();
  const name = locale === "en" && clinic.nameEn ? clinic.nameEn : clinic.nameAr;

  return (
    <div style={brandStyle(clinic.brandColor)}>
      <div className="mb-8 flex items-center gap-4">
        <ClinicMark slug={clinic.slug} logoKey={clinic.logoKey} nameAr={clinic.nameAr} size={56} />
        <div className="min-w-0">
          <h1 className="truncate text-[24px] font-semibold leading-tight">{name}</h1>
          <p className="mt-0.5 text-[15px] text-muted">{t("subtitle")}</p>
        </div>
      </div>
      <LoginForm emailReset={emailAvailable()} />
    </div>
  );
}

/** admin.<domain>: TebbDesk's own sign-in, ink only, and never "remember this computer". */
async function AdminLogin() {
  const t = await getTranslations("Admin");
  return (
    <div style={{ "--brand": "var(--solid)", "--brand-hover": "var(--solid-hover)" } as CSSProperties}>
      <div className="mb-8">
        <h1 className="text-[24px] font-semibold leading-tight">{t("title")}</h1>
        <p className="mt-0.5 text-[15px] text-muted">{t("loginSubtitle")}</p>
      </div>
      <LoginForm allowTrustDevice={false} />
    </div>
  );
}
