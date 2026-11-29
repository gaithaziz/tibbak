import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { AccessMessage, StaffShell } from "@/features/staff/staff-shell";
import { redirect } from "@/i18n/navigation";
import { getStaffContext } from "@/server/session";
import { getHostTarget } from "@/server/tenant";

export default function HomePage() {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <Home />
    </Suspense>
  );
}

async function Home() {
  const locale = await getLocale();
  const target = await getHostTarget();
  if (target.kind === "root") return <Landing />;
  if (target.kind !== "clinic") notFound();

  const ctx = await getStaffContext();
  switch (ctx.kind) {
    case "no_clinic":
      notFound();
    case "signed_out":
      return redirect({ href: "/login", locale });
    case "needs_two_factor":
      return redirect({ href: "/account/security", locale });
    case "not_member":
    case "clinic_closed":
      return <AccessMessage reason={ctx.kind} />;
    case "ok":
      return (
        <StaffShell ctx={ctx} locale={locale} active="today">
          <TodayPlaceholder />
        </StaffShell>
      );
  }
}

/** Replaced by the Today screen (docs/DESIGN.md › Screen index). */
async function TodayPlaceholder() {
  const t = await getTranslations("Today");
  return (
    <main className="mx-auto w-full max-w-3xl px-8 py-16 text-center">
      <h1 className="text-[20px] font-semibold">{t("emptyTitle")}</h1>
      <p className="mt-1 text-muted">{t("emptyBody")}</p>
    </main>
  );
}

async function Landing() {
  const t = await getTranslations("App");
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-1 px-4">
      <span className="inline-flex size-12 items-center justify-center rounded-button bg-brand text-xl font-semibold text-white">
        ط
      </span>
      <h1 className="mt-3 text-[22px] font-semibold">{t("name")}</h1>
      <p className="text-muted">{t("tagline")}</p>
    </main>
  );
}
