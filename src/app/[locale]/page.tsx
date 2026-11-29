import { PageSkeleton } from "@/components/ui/page";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { collectedOn, patientsWithBalance } from "@/features/billing/service";
import {
  getBookingOptions,
  firstFreeSlot,
  getWorkingHours,
  listDay,
  type Actor,
} from "@/features/appointments/service";
import { AdminGate } from "@/features/admin/admin-gate";
import { StaffGate } from "@/features/staff/staff-gate";
import { Page, PageHeader } from "@/components/ui/page";
import { TodayView } from "@/features/today/today-view";
import { RemindersToSend } from "@/features/reminders/reminders-view";
import { ensureReminders, listReminders } from "@/features/reminders/service";
import { addDays, dateKeyOf, weekdayOf } from "@/lib/tz";
import { redirect } from "@/i18n/navigation";
import { withTenant } from "@/server/db";
import { can } from "@/server/permissions/can";
import { getHostTarget } from "@/server/tenant";

export default function HomePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Home />
    </Suspense>
  );
}

async function Home() {
  const target = await getHostTarget();
  if (target.kind === "root") return <Landing />;
  if (target.kind === "admin") return <AdminHome />;
  if (target.kind !== "clinic") notFound();

  return (
    <StaffGate
      active="today"
      allowed={(ctx) =>
        can(ctx.member, "appointments.view_book", { ownedByMember: true }) ||
        can(ctx.member, "cashbox.manage")
      }
    >
      {async (ctx, locale) => {
        // The accountant has no appointments screen: their home is the cash box.
        if (!can(ctx.member, "appointments.view_book", { ownedByMember: true })) {
          return redirect({ href: "/cashbox", locale });
        }
        const now = new Date();
        const dateKey = dateKeyOf(now);
        const actor: Actor = {
          clinicId: ctx.clinic.id,
          userId: ctx.user.id,
          memberId: ctx.member.id,
          role: ctx.member.role,
        };
        const data = await withTenant(ctx.clinic.id, async (tx) => ({
          options: await getBookingOptions(tx, actor),
          hours: await getWorkingHours(tx, actor),
          appointments: await listDay(tx, actor, dateKey),
          firstFree: await firstFreeSlot(tx, actor, now),
        }));
        const billing = await withTenant(ctx.clinic.id, async (tx) => ({
          unpaid: await patientsWithBalance(tx, [...new Set(data.appointments.map((a) => a.patient.id))]),
          collected: await collectedOn(
            tx,
            { ...actor, discountLimitPct: ctx.member.discountLimitPct },
            dateKey,
          ),
        }));
        // Tomorrow's reminders (manual mode). Built here as well as by the daily job, so the list is
        // right even if the job hasn't run; idempotent.
        const reminderRows = await withTenant(ctx.clinic.id, async (tx) => {
          await ensureReminders(tx, ctx.clinic.id, addDays(dateKey, 1));
          return listReminders(tx, actor, addDays(dateKey, 1));
        });
        const canFlow: Record<string, boolean> = {};
        for (const p of data.options.practitioners) {
          canFlow[p.memberId] = can(ctx.member, "appointments.view_book", {
            mode: "write",
            ownedByMember: p.memberId === ctx.member.id,
          });
        }
        return (
          <TodayView
            dateKey={dateKey}
            now={now}
            appointments={data.appointments}
            practitioners={data.options.practitioners}
            ranges={data.hours[weekdayOf(dateKey)] ?? []}
            firstFree={data.firstFree}
            canFlow={canFlow}
            reminders={
              <RemindersToSend rows={reminderRows} clinicNameAr={ctx.clinic.nameAr} locale={locale} />
            }
            unpaid={billing.unpaid}
            collected={billing.collected}
            canCollect={can(ctx.member, "payments.collect", { mode: "write" })}
            locale={locale}
          />
        );
      }}
    </StaffGate>
  );
}

async function Landing() {
  const t = await getTranslations("App");
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-1 px-4">
      <span className="inline-flex size-12 items-center justify-center rounded-button bg-brand text-xl font-semibold text-white">
        ط
      </span>
      <h1 className="mt-3 text-[22px] font-semibold">{t("name")}</h1>
      <p className="text-muted">{t("tagline")}</p>
    </main>
  );
}

/** The console's home. M1.2 replaces this with the clinics list. */
async function AdminHome() {
  const t = await getTranslations("Admin");
  return (
    <AdminGate>
      {() => (
        <Page>
          <PageHeader title={t("clinics")} />
          <div className="rounded-card border border-line bg-surface px-6 py-10 text-center">
            <h2 className="text-[17px] font-semibold">{t("placeholder.title")}</h2>
            <p className="mt-1 text-muted">{t("placeholder.body")}</p>
          </div>
        </Page>
      )}
    </AdminGate>
  );
}
