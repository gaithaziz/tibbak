import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { Page, PageHeader, PageSkeleton } from "@/components/ui/page";
import { savedReminderText } from "@/features/reminders/custom-text";
import { ReminderTextForm } from "@/features/reminders/reminder-text-form";
import { StaffGate } from "@/features/staff/staff-gate";
import { SALES_WHATSAPP, hasFeature } from "@/features/subscription/catalog";
import { formatDate, formatTime } from "@/lib/format";
import { can } from "@/server/permissions/can";

export async function generateMetadata() {
  const t = await getTranslations("ReminderText");
  return { title: t("title") };
}

/** Settings › WhatsApp reminder: the clinic's own text (Pro). Other plans see the default text and how to upgrade. */
export default function ReminderTextPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StaffGate active="settings" allowed={(ctx) => can(ctx.member, "settings.manage")}>
        {async (ctx) => {
          const t = await getTranslations("ReminderText");
          const ts = await getTranslations("Settings");
          const tPlans = await getTranslations("Plans");
          const ta = await getTranslations({ locale: "ar", namespace: "Reminders" });
          const defaultText = ta.raw("template") as string;
          // A sample appointment tomorrow at 10:30 Amman time, shown the way patients get it (Arabic).
          const at = new Date(Date.UTC(2026, 11, 3, 7, 30));
          const sample = {
            patient: t("samplePatient"),
            clinic: ctx.clinic.nameAr,
            doctor: t("sampleDoctor"),
            date: formatDate(at, "ar"),
            time: formatTime(at, "ar", { suffix: true }),
          };
          const allowed = hasFeature(ctx.clinic.plan, "custom_whatsapp_text");
          return (
            <Page narrow="xl">
              <PageHeader back={{ href: "/settings", label: ts("title") }} title={t("title")} />
              <Card bodyClassName="p-5 sm:p-6">
                <p className="mb-6 max-w-2xl text-[15px] text-muted">{t("body")}</p>
                {allowed ? (
                  <ReminderTextForm
                    initial={savedReminderText(ctx.clinic.settings) ?? ""}
                    defaultText={defaultText}
                    sample={sample}
                  />
                ) : (
                  <div className="flex flex-col gap-4">
                    <div className="rounded-card border border-wa-line bg-wa-bg p-4">
                      <p dir="rtl" lang="ar" className="whitespace-pre-wrap text-[15px] leading-[1.8]">
                        {ta("template", sample)}
                      </p>
                    </div>
                    <p className="text-[15px] text-muted">{tPlans("required")}</p>
                    <a
                      href={`https://wa.me/${SALES_WHATSAPP}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-11 w-fit items-center rounded-button border border-line-strong px-4 text-[15px] font-medium hover:bg-surface-3"
                    >
                      {tPlans("upgrade.cta")}
                    </a>
                  </div>
                )}
              </Card>
            </Page>
          );
        }}
      </StaffGate>
    </Suspense>
  );
}
