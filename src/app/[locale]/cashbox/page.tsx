import { Page, PageHeader, PageSkeleton } from "@/components/ui/page";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { CloseCashBoxForm } from "@/features/billing/close-form";
import { getCashBox } from "@/features/billing/service";
import { StaffGate } from "@/features/staff/staff-gate";
import { formatDate, formatMoney, formatTime } from "@/lib/format";
import { dateKeyOf } from "@/lib/tz";
import { withTenant } from "@/server/db";
import { can } from "@/server/permissions/can";

export async function generateMetadata() {
  const t = await getTranslations("Cashbox");
  return { title: t("title") };
}

export default function CashboxPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StaffGate active="cashbox" allowed={(ctx) => can(ctx.member, "cashbox.manage", { mode: "write" })}>
        {async (ctx, locale) => {
          const t = await getTranslations("Cashbox");
          const tb = await getTranslations("Billing");
          const now = new Date();
          const actor = {
            clinicId: ctx.clinic.id,
            userId: ctx.user.id,
            memberId: ctx.member.id,
            role: ctx.member.role,
            discountLimitPct: ctx.member.discountLimitPct,
          };
          const box = await withTenant(ctx.clinic.id, (tx) => getCashBox(tx, actor, dateKeyOf(now)));
          const m = (n: number) => formatMoney(n, locale);
          const diff = box.differenceFils;
          return (
            <Page narrow="md">
              <PageHeader title={t("title")} meta={formatDate(now, locale, { weekday: true })} />

              <dl className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(["cash", "card", "cliq", "insurance"] as const).map((k) => (
                  <div key={k} className="rounded-card border border-line bg-surface px-4 py-3">
                    <dt className="text-[13px] text-muted">{tb(`methods.${k}`)}</dt>
                    <dd className="num mt-1 whitespace-nowrap text-[20px] font-semibold leading-tight">
                      {m(box.totals[k])}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-4 flex items-baseline justify-between rounded-card bg-surface-2 px-4 py-3 text-[15px]">
                {t("collected")}
                <span className="num text-[20px] font-semibold">{m(box.collectedFils)}</span>
              </p>

              {box.closed ? (
                <section
                  className="mt-6 rounded-card border border-line bg-surface p-5"
                  aria-label={t("closedTitle")}
                >
                  <h2 className="text-[17px] font-semibold">{t("closedTitle")}</h2>
                  <dl className="mt-3 grid grid-cols-3 gap-4 text-[15px]">
                    <div>
                      <dt className="text-[13px] text-muted">{t("expected")}</dt>
                      <dd className="num font-semibold">{m(box.expectedCashFils)}</dd>
                    </div>
                    <div>
                      <dt className="text-[13px] text-muted">{t("counted")}</dt>
                      <dd className="num font-semibold">{m(box.countedCashFils ?? 0)}</dd>
                    </div>
                    <div>
                      <dt className="text-[13px] text-muted">{t("difference")}</dt>
                      <dd className={`num font-semibold ${diff ? "text-amber-text" : ""}`}>{m(diff ?? 0)}</dd>
                    </div>
                  </dl>
                  {box.closedAt && (
                    <p className="num mt-3 text-[13px] text-muted">
                      {t("closedAt", { time: formatTime(box.closedAt, locale) })}
                    </p>
                  )}
                </section>
              ) : (
                <section
                  className="mt-6 rounded-card border border-line bg-surface p-5"
                  aria-label={t("closeTitle")}
                >
                  <h2 className="text-[17px] font-semibold">{t("closeTitle")}</h2>
                  <p className="mt-1 text-[15px] text-muted">
                    {t("expected")}:{" "}
                    <span className="num font-semibold text-ink">{m(box.expectedCashFils)}</span>
                  </p>
                  <CloseCashBoxForm
                    expectedLabel={formatMoney(box.expectedCashFils, "en", { unit: false }).replace(/,/g, "")}
                  />
                </section>
              )}
            </Page>
          );
        }}
      </StaffGate>
    </Suspense>
  );
}
