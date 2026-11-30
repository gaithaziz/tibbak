import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { Page, PageHeader, PageSkeleton } from "@/components/ui/page";
import { PACK_KEYS, getPack } from "@/features/packs";
import { PackPicker } from "@/features/packs/pack-picker";
import { ClinicForm } from "@/features/settings/clinic-form";
import { getIdentity } from "@/features/settings/clinic";
import { StaffGate } from "@/features/staff/staff-gate";
import { Link } from "@/i18n/navigation";
import { withTenant } from "@/server/db";
import { can } from "@/server/permissions/can";

export async function generateMetadata() {
  const t = await getTranslations("Settings.clinic");
  return { title: t("title") };
}

export default function ClinicSettingsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StaffGate active="settings" allowed={(ctx) => can(ctx.member, "settings.manage")}>
        {async (ctx) => {
          const t = await getTranslations("Settings.clinic");
          const tp = await getTranslations("Packs");
          const actor = {
            clinicId: ctx.clinic.id,
            userId: ctx.user.id,
            memberId: ctx.member.id,
            role: ctx.member.role,
          };
          const initial = await withTenant(ctx.clinic.id, (tx) => getIdentity(tx, actor));
          return (
            <Page narrow="lg">
              <PageHeader
                title={t("title")}
                actions={
                  <Link href="/settings" className="text-muted hover:underline">
                    {t("back")}
                  </Link>
                }
              />
              <div className="flex flex-col gap-4">
                <Card bodyClassName="p-5 sm:p-6">
                  <ClinicForm initial={initial} />
                </Card>
                <Card title={tp("title")}>
                  <PackPicker
                    current={ctx.clinic.specialtyPack}
                    keys={PACK_KEYS}
                    drafts={PACK_KEYS.filter((k) => getPack(k).status === "draft")}
                  />
                </Card>
              </div>
            </Page>
          );
        }}
      </StaffGate>
    </Suspense>
  );
}
