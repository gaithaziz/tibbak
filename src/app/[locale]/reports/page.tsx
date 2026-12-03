import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/page";
import { AdminGate } from "@/features/admin/admin-gate";
import { monthly, monthlyRecurringFils, usageByClinic } from "@/features/admin/reports";
import { ReportsView } from "@/features/admin/reports-view";
import { listClinics } from "@/features/admin/service";
import type { Locale } from "@/i18n/routing";
import { platformDb } from "@/server/db/platform";

export async function generateMetadata() {
  const t = await getTranslations("Admin.reports");
  return { title: t("title") };
}

/** admin.<domain>/reports: the business at a glance (docs/PLANS-PRO-ADMIN-PLAN.md, phase 3). */
export default function ReportsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Reports />
    </Suspense>
  );
}

async function Reports() {
  const locale = (await getLocale()) as Locale;
  return (
    <AdminGate active="reports">
      {async () => {
        const db = platformDb();
        const now = new Date();
        const [rows, months, mrrFils, usage] = await Promise.all([
          listClinics(db),
          monthly(db, now),
          monthlyRecurringFils(db, now),
          usageByClinic(db, new Date(now.getTime() - 30 * 86_400_000)),
        ]);
        return (
          <ReportsView
            rows={rows}
            months={months}
            mrrFils={mrrFils}
            usage={usage}
            locale={locale}
            now={now}
          />
        );
      }}
    </AdminGate>
  );
}
