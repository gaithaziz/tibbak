import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ActiveToggle } from "@/features/settings/active-toggle";
import { listServices } from "@/features/settings/service";
import { ServiceFormDialog } from "@/features/settings/service-form";
import { StaffGate } from "@/features/staff/staff-gate";
import { Link } from "@/i18n/navigation";
import { formatMoney, formatNumber } from "@/lib/format";
import { withTenant } from "@/server/db";
import { can } from "@/server/permissions/can";

export async function generateMetadata() {
  const t = await getTranslations("Settings.services");
  return { title: t("title") };
}

export default function ServicesPage() {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <StaffGate active="settings" allowed={(ctx) => can(ctx.member, "settings.manage")}>
        {async (ctx, locale) => {
          const t = await getTranslations("Settings.services");
          const actor = {
            clinicId: ctx.clinic.id,
            userId: ctx.user.id,
            memberId: ctx.member.id,
            role: ctx.member.role,
          };
          const rows = await withTenant(ctx.clinic.id, (tx) => listServices(tx, actor));
          return (
            <main className="mx-auto w-full max-w-4xl px-4 sm:px-8 py-8">
              <Link href="/settings" className="text-[13px] text-muted hover:text-ink">
                ‹ {t("back")}
              </Link>
              <div className="mt-2 flex items-center gap-3">
                <h1 className="text-[22px] font-semibold">{t("title")}</h1>
                <div className="flex-1" />
                <ServiceFormDialog triggerClassName="rounded-button bg-brand px-4 py-2 font-medium text-white hover:bg-brand-hover" />
              </div>
              {rows.length === 0 ? (
                <div className="mt-16 text-center">
                  <h2 className="text-[17px] font-semibold">{t("empty.title")}</h2>
                  <p className="mt-1 text-muted">{t("empty.body")}</p>
                </div>
              ) : (
                <table className="mt-6 w-full border-y border-line text-[14px]">
                  <thead className="text-[12px] text-muted">
                    <tr className="text-start">
                      <th className="px-2 py-2 text-start font-medium">{t("nameAr")}</th>
                      <th className="px-2 py-2 text-start font-medium">{t("duration")}</th>
                      <th className="px-2 py-2 text-start font-medium">{t("price")}</th>
                      <th className="px-2 py-2 text-start font-medium">{t("bookableOnline")}</th>
                      <th className="px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line-soft">
                    {rows.map((s) => (
                      <tr key={s.id} className={s.active ? "" : "text-faint"}>
                        <td className="px-2 py-2.5 text-[15px] font-medium">
                          {locale === "en" && s.nameEn ? s.nameEn : s.nameAr}
                          {!s.active && (
                            <span className="ms-2 text-[12px] font-normal text-muted">{t("inactive")}</span>
                          )}
                        </td>
                        <td className="num px-2">
                          {t("minutes", { n: formatNumber(s.durationMin, locale) })}
                        </td>
                        <td className="num px-2">{formatMoney(s.priceFils, locale)}</td>
                        <td className="px-2">{s.isBookableOnline ? t("yes") : t("no")}</td>
                        <td className="px-2 text-end">
                          <span className="inline-flex items-center gap-1">
                            <ServiceFormDialog
                              triggerClassName="rounded-control px-2.5 py-1 text-[13px] hover:bg-surface-2"
                              service={{
                                id: s.id,
                                nameAr: s.nameAr,
                                nameEn: s.nameEn,
                                durationMin: s.durationMin,
                                price: formatMoney(s.priceFils, "en", { unit: false }).replace(/,/g, ""),
                                isBookableOnline: s.isBookableOnline,
                              }}
                            />
                            <ActiveToggle id={s.id} active={s.active} />
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </main>
          );
        }}
      </StaffGate>
    </Suspense>
  );
}
