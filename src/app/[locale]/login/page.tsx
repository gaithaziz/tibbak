import { BrandWordmark } from "@/components/brand";
import { LanguageSwitch } from "@/components/language-switch";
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
    <main className="relative flex min-h-screen items-center justify-center bg-surface-3 px-4 py-10">
      <LanguageSwitch className="absolute end-4 top-4 inline-flex h-10 items-center px-2 text-[14px] text-ink-2 hover:text-ink" />
      <Suspense fallback={<div className="h-[360px] w-full max-w-sm" />}>
        <ClinicLogin />
      </Suspense>
    </main>
  );
}

/** The form only renders for a real clinic; unknown subdomains get "not found". */
async function ClinicLogin() {
  if ((await getHostTarget()).kind === "admin") return <AdminLogin />;
  const clinic = await getCurrentClinic();
  if (!clinic) return <UnknownClinic />;
  const t = await getTranslations("Login");
  const locale = await getLocale();
  const name = locale === "en" && clinic.nameEn ? clinic.nameEn : clinic.nameAr;

  return (
    <div className="w-full max-w-sm">
      <div className="mb-5 flex justify-center">
        <BrandWordmark height={40} />
      </div>
      <div
        className="w-full rounded-dialog border border-line bg-surface p-7"
        style={brandStyle(clinic.brandColor)}
      >
        <div className="mb-6 flex items-center gap-3">
          <ClinicMark slug={clinic.slug} logoKey={clinic.logoKey} nameAr={clinic.nameAr} size={40} />
          <div>
            <h1 className="text-[18px] font-semibold leading-tight">{name}</h1>
            <p className="text-[14px] text-muted">{t("subtitle")}</p>
          </div>
        </div>
        <LoginForm emailReset={emailAvailable()} />
      </div>
    </div>
  );
}

/** admin.<domain>: TebbDesk's own sign-in, ink only, and never "remember this computer". */
async function AdminLogin() {
  const t = await getTranslations("Admin");
  return (
    <div className="w-full max-w-sm">
      <div className="mb-5 flex justify-center">
        <BrandWordmark height={40} />
      </div>
      <div
        className="w-full rounded-dialog border border-line bg-surface p-7"
        style={{ "--brand": "var(--ink)", "--brand-hover": "var(--ink-2)" } as CSSProperties}
      >
        <div className="mb-6">
          <h1 className="text-[18px] font-semibold leading-tight">{t("title")}</h1>
          <p className="text-[14px] text-muted">{t("loginSubtitle")}</p>
        </div>
        <LoginForm allowTrustDevice={false} />
      </div>
    </div>
  );
}
