import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { HoursEditor } from "@/features/settings/hours-editor";
import { getBranchHours } from "@/features/settings/service";
import { StaffGate } from "@/features/staff/staff-gate";
import { Link } from "@/i18n/navigation";
import { withTenant } from "@/server/db";
import { can } from "@/server/permissions/can";

export async function generateMetadata() {
  const t = await getTranslations("Settings.hours");
  return { title: t("title") };
}

export default function HoursPage() {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <StaffGate active="settings" allowed={(ctx) => can(ctx.member, "settings.manage")}>
        {async (ctx) => {
          const t = await getTranslations("Settings.hours");
          const actor = {
            clinicId: ctx.clinic.id,
            userId: ctx.user.id,
            memberId: ctx.member.id,
            role: ctx.member.role,
          };
          const branch = await withTenant(ctx.clinic.id, (tx) => getBranchHours(tx, actor));
          return (
            <main className="mx-auto w-full max-w-3xl px-4 sm:px-8 py-8">
              <Link href="/settings" className="text-[13px] text-muted hover:text-ink">
                ‹ {t("back")}
              </Link>
              <h1 className="mt-2 text-[22px] font-semibold">{t("title")}</h1>
              {branch ? (
                <HoursEditor initial={branch.hours} branchName={branch.name} />
              ) : (
                <p className="mt-10 text-muted">{t("noBranch")}</p>
              )}
            </main>
          );
        }}
      </StaffGate>
    </Suspense>
  );
}
