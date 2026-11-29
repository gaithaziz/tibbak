import { brandStyle } from "@/lib/brand";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/page";
import { ChangePasswordForm } from "@/features/auth/change-password-form";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { redirect } from "@/i18n/navigation";
import { getStaffContext } from "@/server/session";

export async function generateMetadata() {
  const t = await getTranslations("Password");
  return { title: t("title") };
}

export default function PasswordPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Password />
    </Suspense>
  );
}

async function Password() {
  const locale = await getLocale();
  const t = await getTranslations("Password");
  const tShell = await getTranslations("Shell");
  const ctx = await getStaffContext();
  if (ctx.kind === "no_clinic") notFound();
  if (ctx.kind === "signed_out") return redirect({ href: "/login", locale });
  if (ctx.kind !== "must_change_password") return redirect({ href: "/", locale });
  return (
    <main
      className="flex min-h-screen items-center justify-center bg-surface-3 px-4 py-10"
      style={brandStyle(ctx.clinic.brandColor)}
    >
      <div className="w-full max-w-md rounded-dialog border border-line bg-surface p-7">
        <h1 className="text-[20px] font-semibold">{t("title")}</h1>
        <p className="mt-1 text-muted">{t("body")}</p>
        <ChangePasswordForm />
        <SignOutButton label={tShell("signOut")} className="mt-4 text-[14px] text-muted hover:underline" />
      </div>
    </main>
  );
}
