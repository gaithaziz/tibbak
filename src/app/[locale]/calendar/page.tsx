import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Page, PageHeader } from "@/components/ui/page";
import { z } from "zod";
import { CalendarDay } from "@/features/appointments/calendar-day";
import { CalendarWeek } from "@/features/appointments/calendar-week";
import {
  getBookingOptions,
  getWorkingHours,
  listAppointments,
  type Actor,
} from "@/features/appointments/service";
import { StaffGate } from "@/features/staff/staff-gate";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/format";
import { addDays, dateKeyOf, dayBounds, isDateKey, localToUtc, weekdayOf } from "@/lib/tz";
import { withTenant } from "@/server/db";
import { can } from "@/server/permissions/can";

export async function generateMetadata() {
  const t = await getTranslations("Calendar");
  return { title: t("title") };
}

export default function CalendarPage({ searchParams }: PageProps<"/[locale]/calendar">) {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <StaffGate
        active="calendar"
        allowed={(ctx) => can(ctx.member, "appointments.view_book", { ownedByMember: true })}
      >
        {async (ctx, locale) => {
          const t = await getTranslations("Calendar");
          const params = z
            .object({
              d: z.string().refine(isDateKey).optional().catch(undefined),
              view: z.enum(["day", "week"]).catch("day"),
            })
            .parse(await searchParams);
          const todayKey = dateKeyOf(new Date());
          const dateKey = params.d ?? todayKey;
          const view = params.view;

          // Weeks start on Saturday (Jordan's clinic week).
          const WEEK_ORDER = ["sat", "sun", "mon", "tue", "wed", "thu", "fri"];
          const weekStartKey = addDays(dateKey, -WEEK_ORDER.indexOf(weekdayOf(dateKey)));
          const rangeStart = view === "week" ? weekStartKey : dateKey;
          const rangeEnd = addDays(rangeStart, view === "week" ? 7 : 1);

          const actor: Actor = {
            clinicId: ctx.clinic.id,
            userId: ctx.user.id,
            memberId: ctx.member.id,
            role: ctx.member.role,
          };
          const { options, hours, appointments } = await withTenant(ctx.clinic.id, async (tx) => ({
            options: await getBookingOptions(tx, actor),
            hours: await getWorkingHours(tx, actor),
            appointments: await listAppointments(tx, actor, {
              from: dayBounds(rangeStart).start,
              to: dayBounds(rangeEnd).start,
            }),
          }));

          const canBook: Record<string, boolean> = {};
          const canManage: Record<string, boolean> = {};
          for (const p of options.practitioners) {
            const own = p.memberId === ctx.member.id;
            canBook[p.memberId] = can(ctx.member, "appointments.view_book", {
              mode: "write",
              ownedByMember: own,
            });
            canManage[p.memberId] = can(ctx.member, "appointments.move_cancel", {
              mode: "write",
              ownedByMember: own,
            });
          }

          const step = view === "week" ? 7 : 1;
          const link = (d: string, v = view) => `/calendar?d=${d}${v === "week" ? "&view=week" : ""}`;
          const days = Array.from({ length: 7 }, (_, i) => {
            const key = addDays(weekStartKey, i);
            return { key, date: localToUtc(key, 12 * 60) };
          });
          const title =
            view === "week"
              ? `${formatDate(days[0].date, locale, { withYear: false })} – ${formatDate(days[6].date, locale)}`
              : formatDate(localToUtc(dateKey, 12 * 60), locale, { weekday: true });

          return (
            <Page>
              <PageHeader
                title={title}
                actions={
                  <>
                    <nav aria-label={t("navLabel")} className="flex items-center gap-1 text-[15px]">
                      <Link
                        href={link(addDays(dateKey, -step))}
                        aria-label={t("prev")}
                        className="rounded-control px-2.5 py-1.5 text-muted hover:bg-surface-2 hover:text-ink"
                      >
                        {locale === "ar" ? "›" : "‹"}
                      </Link>
                      <Link
                        href={link(todayKey)}
                        className="rounded-control px-2.5 py-1.5 text-muted hover:bg-surface-2 hover:text-ink"
                      >
                        {t("today")}
                      </Link>
                      <Link
                        href={link(addDays(dateKey, step))}
                        aria-label={t("next")}
                        className="rounded-control px-2.5 py-1.5 text-muted hover:bg-surface-2 hover:text-ink"
                      >
                        {locale === "ar" ? "‹" : "›"}
                      </Link>
                    </nav>
                    <div
                      role="group"
                      aria-label={t("viewLabel")}
                      className="flex rounded-control bg-surface-2 p-0.5 text-[14px]"
                    >
                      {(["day", "week"] as const).map((v) => (
                        <Link
                          key={v}
                          href={link(dateKey, v)}
                          aria-current={v === view ? "page" : undefined}
                          className={`rounded-chip px-3 py-1 ${v === view ? "bg-surface font-medium text-ink shadow-sm" : "text-muted"}`}
                        >
                          {t(v)}
                        </Link>
                      ))}
                    </div>
                  </>
                }
              />
              {view === "day" ? (
                <CalendarDay
                  key={dateKey}
                  dateKey={dateKey}
                  isToday={dateKey === todayKey}
                  ranges={hours[weekdayOf(dateKey)] ?? []}
                  practitioners={options.practitioners}
                  appointments={appointments}
                  canBook={canBook}
                  canManage={canManage}
                />
              ) : (
                <CalendarWeek
                  days={days}
                  appointments={appointments}
                  practitioners={options.practitioners}
                  locale={locale}
                  todayKey={todayKey}
                />
              )}
            </Page>
          );
        }}
      </StaffGate>
    </Suspense>
  );
}
