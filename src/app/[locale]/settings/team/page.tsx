import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { Page, PageHeader, PageSkeleton } from "@/components/ui/page";
import { StaffGate } from "@/features/staff/staff-gate";
import { listTeam } from "@/features/team/service";
import { AddMemberForm, MemberRow } from "@/features/team/team-view";
import { Link } from "@/i18n/navigation";
import { formatNumber } from "@/lib/format";
import { withTenant } from "@/server/db";
import { can } from "@/server/permissions/can";

export async function generateMetadata() {
  const t = await getTranslations("Team");
  return { title: t("title") };
}

export default function TeamPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StaffGate active="settings" allowed={(ctx) => can(ctx.member, "settings.manage")}>
        {async (ctx, locale) => {
          const t = await getTranslations("Team");
          const actor = {
            clinicId: ctx.clinic.id,
            userId: ctx.user.id,
            memberId: ctx.member.id,
            role: ctx.member.role,
            discountLimitPct: ctx.member.discountLimitPct,
          };
          const { rows, seats } = await withTenant(ctx.clinic.id, (tx) => listTeam(tx, actor));
          const seatsFull = seats.limit !== null && seats.used >= seats.limit;
          return (
            <Page narrow="xl">
              <PageHeader
                title={t("title")}
                meta={
                  <span>
                    {t("seats", {
                      used: formatNumber(seats.used, locale),
                      limit: seats.limit === null ? "∞" : formatNumber(seats.limit, locale),
                    })}
                  </span>
                }
                actions={
                  <Link href="/settings" className="text-muted hover:underline">
                    {t("back")}
                  </Link>
                }
              />
              <div className="flex flex-col gap-4">
                <Card>
                  <AddMemberForm seatsFull={seatsFull} />
                </Card>
                <Card title={t("members")} count={formatNumber(rows.length, locale)}>
                  <ul>
                    {rows.map((r) => (
                      <MemberRow key={r.memberId} row={r} isSelf={r.userId === ctx.user.id} />
                    ))}
                  </ul>
                </Card>
              </div>
            </Page>
          );
        }}
      </StaffGate>
    </Suspense>
  );
}
