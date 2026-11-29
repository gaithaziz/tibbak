import { Page, PageHeader } from "@/components/ui/page";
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
    <Suspense fallback={<div className="min-h-screen" />}>
      <StaffGate active="settings" allowed={(ctx) => can(ctx.member, "settings.manage")}>
        {async () => {
          const t = await getTranslations("Settings");
          return (
            <Page narrow="md">
              <PageHeader title={t("title")} />
              <ul className=" divide-y divide-line-soft border-y border-line">
                {(["services", "hours"] as const).map((key) => (
                  <li key={key}>
                    <Link
                      href={`/settings/${key}`}
                      className="flex min-h-14 items-center justify-between px-2 hover:bg-surface-3"
                    >
                      <span>
                        <span className="block text-[16px] font-medium">{t(`${key}.title`)}</span>
                        <span className="block text-[14px] text-muted">{t(`${key}.hint`)}</span>
                      </span>
                      <span aria-hidden className="text-muted">
                        ‹
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Page>
          );
        }}
      </StaffGate>
    </Suspense>
  );
}
