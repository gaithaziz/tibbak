import { Page, PageHeader, PageSkeleton } from "@/components/ui/page";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { StaffGate } from "@/features/staff/staff-gate";
import { Link } from "@/i18n/navigation";
import { can } from "@/server/permissions/can";

export async function generateMetadata() {
  const t = await getTranslations("Settings");
  return { title: t("title") };
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StaffGate active="settings" allowed={(ctx) => can(ctx.member, "settings.manage")}>
        {async (_ctx, locale) => {
          const t = await getTranslations("Settings");
          return (
            <Page>
              <PageHeader title={t("title")} />
              <ul className="grid gap-4 sm:grid-cols-2">
                {(["clinic", "services", "hours", "calendar", "booking", "team", "export"] as const).map(
                  (key) => (
                    <li key={key}>
                      <Link
                        href={`/settings/${key}`}
                        className="flex min-h-24 items-center justify-between gap-4 rounded-card border border-line px-5 py-4 hover:bg-surface-3"
                      >
                        <span>
                          <span className="block text-[17px] font-medium">
                            {t(`${key === "clinic" ? "clinicCard" : key}.title`)}
                          </span>
                          <span className="mt-1 block text-[14px] text-muted">
                            {t(`${key === "clinic" ? "clinicCard" : key}.hint`)}
                          </span>
                        </span>
                        <span aria-hidden className="text-[18px] text-muted">
                          {locale === "ar" ? "‹" : "›"}
                        </span>
                      </Link>
                    </li>
                  ),
                )}
              </ul>
            </Page>
          );
        }}
      </StaffGate>
    </Suspense>
  );
}
