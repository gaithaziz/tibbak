import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { BookingFlow } from "@/features/booking/booking-flow";
import { PublicShell } from "@/features/booking/public-shell";
import { loadPublicClinic, publicOptions } from "@/features/booking/service";
import { turnstileMode } from "@/features/booking/turnstile";
import { withTenant } from "@/server/db";
import { getEnv } from "@/server/env";
import { getHostTarget } from "@/server/tenant";

export async function generateMetadata() {
  const t = await getTranslations("Book");
  return { title: t("title") };
}

export default function BookPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-surface-3" />}>
      <Booking />
    </Suspense>
  );
}

async function Booking() {
  const target = await getHostTarget();
  if (target.kind !== "clinic") notFound();
  const clinic = await loadPublicClinic(target.slug);
  const t = await getTranslations("Book");
  if (!clinic || turnstileMode() === "closed") {
    // Either the clinic doesn't take online bookings or the bot check isn't set up: say so plainly, never half-work.
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center px-4 py-10 text-center">
        <h1 className="text-[20px] font-semibold">{t("unavailable.title")}</h1>
        <p className="mt-2 text-muted">{t("unavailable.body")}</p>
      </main>
    );
  }
  const options = await withTenant(clinic.id, (tx) => publicOptions(tx, clinic));
  return (
    <PublicShell clinic={clinic}>
      <p className="mb-5 text-[15px] text-muted">{t("intro")}</p>
      {options.services.length === 0 ? (
        <p className="text-muted">{t("noServices")}</p>
      ) : (
        <BookingFlow
          services={options.services}
          doctors={options.practitioners}
          turnstileSiteKey={turnstileMode() === "required" ? (getEnv().TURNSTILE_SITE_KEY ?? null) : null}
        />
      )}
    </PublicShell>
  );
}
