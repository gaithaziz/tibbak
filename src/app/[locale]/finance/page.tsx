import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { FINANCE_TABS, FinanceView, OwnIncomeView } from "@/features/finance/finance-view";
import { financeMonth, monthKeyOf, ownIncome, recurringFor, reports } from "@/features/finance/service";
import { PageSkeleton } from "@/components/ui/page";
import { StaffGate } from "@/features/staff/staff-gate";
import { dateKeyOf } from "@/lib/tz";
import { withTenant } from "@/server/db";
import { grantOf } from "@/server/permissions/can";

export async function generateMetadata() {
  const t = await getTranslations("Finance");
  return { title: t("title") };
}

export default function FinancePage({ searchParams }: PageProps<"/[locale]/finance">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StaffGate active="finance" allowed={(ctx) => Boolean(grantOf(ctx.member, "finance.view"))}>
        {async (ctx, locale) => {
          const now = new Date();
          const sp = await searchParams;
          const raw = sp.month;
          const tab = FINANCE_TABS.find((k) => k === sp.tab) ?? "overview";
          const month = monthKeyOf(typeof raw === "string" ? raw : undefined, now);
          const actor = {
            clinicId: ctx.clinic.id,
            userId: ctx.user.id,
            memberId: ctx.member.id,
            role: ctx.member.role,
          };
          if (grantOf(ctx.member, "finance.view")?.level !== "full") {
            const own = await withTenant(ctx.clinic.id, (tx) => ownIncome(tx, actor, month));
            return <OwnIncomeView own={own} locale={locale} />;
          }
          const [data, rep, recurring] = await withTenant(
            ctx.clinic.id,
            async (tx) =>
              [
                await financeMonth(tx, actor, month, now),
                await reports(tx, actor, month),
                await recurringFor(tx, actor, month, now),
              ] as const,
          );
          return (
            <FinanceView
              data={data}
              reports={rep}
              recurring={recurring}
              locale={locale}
              today={dateKeyOf(now)}
              tab={tab}
            />
          );
        }}
      </StaffGate>
    </Suspense>
  );
}
