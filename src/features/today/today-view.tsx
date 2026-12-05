import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { HoverCard } from "@/components/ui/hover-card";
import { AppointmentCard } from "@/features/appointments/appointment-card";
import { Page, PageHeader } from "@/components/ui/page";
import { SegmentedBar } from "@/components/ui/segmented-bar";
import type { AppointmentView, PractitionerOption } from "@/features/appointments/service";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { formatDate, formatMoney, formatNumber, formatTime } from "@/lib/format";
import { dayBounds, parseHm } from "@/lib/tz";
import { WalkIn } from "@/features/appointments/walk-in";
import { AutoRefresh } from "./auto-refresh";
import { BookNextButton } from "@/features/appointments/book-next";
import { CollectDialog } from "@/features/billing/collect-dialog";
import { ConfirmButton } from "./confirm-button";
import { ScrollToNow } from "./scroll-to-now";
import { FlowButton } from "./flow-button";
import { DEFAULT_AMBER_MIN, buildToday, waitingMinutes } from "./summary";

type Props = {
  dateKey: string;
  now: Date;
  appointments: AppointmentView[];
  practitioners: PractitionerOption[];
  ranges: [string, string][];
  firstFree: { start: Date; practitionerId: string } | null;
  /** Which practitioners the signed-in member may run the flow for (own-scope roles: themselves). */
  canFlow: Record<string, boolean>;
  /** Patients with an unpaid balance (decides «للدفع»). */
  unpaid: Set<string>;
  /** Collected today; null for roles that may not see money. */
  collected: number | null;
  canCollect: boolean;
  /** May register a visitor without an appointment (booking permission). */
  canWalkIn?: boolean;
  /** «تذكيرات للإرسال», a card under the schedule. */
  reminders?: ReactNode;
  /** Reminders still to send (the tab count). */
  reminderCount?: number;
  /** Online bookings waiting for approval, shown above the day's numbers. */
  approvals?: ReactNode;
  /** Which list the tabs show under the schedule. */
  tab?: "coming" | "reminders";
  locale: Locale;
};

const action = "inline-flex min-h-9 items-center rounded-button px-3.5 text-[14px] font-medium";
const primary = `${action} bg-brand text-white hover:bg-brand-hover`;
const secondary = `${action} border border-line-strong hover:bg-surface-2`;
const quiet = `${action} text-muted hover:bg-surface-2 hover:text-ink`;

export async function TodayView({
  dateKey,
  now,
  appointments,
  practitioners,
  ranges,
  firstFree,
  canFlow,
  unpaid,
  collected,
  canCollect,
  canWalkIn,
  reminders,
  reminderCount = 0,
  approvals,
  tab = "coming",
  locale,
}: Props) {
  const t = await getTranslations("Today");
  const ta = await getTranslations("Appointments");
  const tr = await getTranslations("Reminders");
  const { columns, counts, longestWait } = buildToday(appointments, now, DEFAULT_AMBER_MIN, unpaid);
  const n = (v: number) => formatNumber(v, locale);
  const doctor = (id: string) => practitioners.find((p) => p.memberId === id)?.name ?? "";
  const name = (a: AppointmentView) =>
    locale === "en" && a.patient.nameEn ? a.patient.nameEn : a.patient.nameAr;
  const service = (a: AppointmentView) =>
    locale === "en" && a.service.nameEn ? a.service.nameEn : a.service.nameAr;
  const inQueue = columns.waiting.length + columns.withDoctor.length + columns.toPay.length;

  return (
    <Page>
      <AutoRefresh />
      <PageHeader
        title={t("title")}
        meta={formatDate(now, locale, { weekday: true })}
        actions={
          canWalkIn ? (
            <WalkIn className="rounded-button border border-line-strong px-4 py-2 font-medium hover:bg-surface-2" />
          ) : undefined
        }
      />

      {approvals && <div className="mb-4">{approvals}</div>}

      {/* Numbers first: the day at a glance (docs/DESIGN.md: dashboards open with visuals, not sentences). */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card label={t("summary")} className="lg:col-span-12">
          <div
            className={`grid sm:[&>*+*]:border-s sm:[&>*+*]:border-line max-sm:divide-y max-sm:divide-line ${
              collected === null
                ? "sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
                : "sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]"
            }`}
          >
            <div className="p-5">
              <div className="mb-4 flex items-baseline gap-2">
                <span className="num text-[28px] font-semibold leading-none">{n(counts.total)}</span>
                <span className="text-[15px] text-muted">{t("appointmentsToday")}</span>
              </div>
              <SegmentedBar
                numberFormat={n}
                segments={[
                  {
                    key: "coming",
                    label: t("columns.coming"),
                    value: counts.coming,
                    className: "bg-surface-2 border border-line-strong text-ink",
                  },
                  {
                    key: "waiting",
                    label: t("columns.waiting"),
                    value: counts.waiting,
                    className: "bg-solid-hover text-white",
                  },
                  {
                    key: "withDoctor",
                    label: t("columns.withDoctor"),
                    value: counts.withDoctor,
                    className: "bg-brand text-white",
                  },
                  { key: "done", label: t("done"), value: counts.done, className: "bg-done text-ink-2" },
                  {
                    key: "noShow",
                    label: ta("status.no_show"),
                    value: counts.noShow,
                    className: "bg-red-fill text-white",
                  },
                ]}
              />
            </div>
            <div className="p-5">
              <p className="text-[14px] text-muted">{t("firstFree")}</p>
              <p className="num mt-2 text-[28px] font-semibold leading-none">
                {firstFree ? formatTime(firstFree.start, locale) : "—"}
              </p>
              <p className="mt-2 truncate text-[14px] text-muted">
                {firstFree ? doctor(firstFree.practitionerId) : t("noFree")}
              </p>
            </div>
            {collected !== null && (
              <div className="p-5">
                <p className="text-[14px] text-muted">{t("collectedToday")}</p>
                <p className="num mt-2 whitespace-nowrap text-[28px] font-semibold leading-none">
                  {formatMoney(collected, locale)}
                </p>
                <p className="mt-2 text-[14px] text-muted">
                  {t("toPayCount", { n: n(columns.toPay.length) })}
                </p>
              </div>
            )}
          </div>
        </Card>

        {/* The schedule is the one rich moment on the page: the full width, so a whole day fits without scrolling. */}
        <div className="col-span-2 min-w-0 max-lg:order-2 lg:col-span-12">
          <Schedule
            dateKey={dateKey}
            now={now}
            appointments={appointments}
            practitioners={practitioners}
            ranges={ranges}
            locale={locale}
          />
        </div>

        {/* Main column: who is coming next, and tomorrow's reminders. */}
        <div className="col-span-2 flex min-w-0 flex-col gap-4 max-lg:order-3 lg:col-span-8">
          <nav aria-label={t("lists")} className="flex gap-1 border-b border-line">
            {(["coming", "reminders"] as const).map((k) => (
              <Link
                key={k}
                href={{ pathname: "/", query: { tab: k } }}
                aria-current={tab === k ? "page" : undefined}
                className={`-mb-px border-b-2 px-4 py-2.5 text-[15px] ${tab === k ? "border-brand font-medium text-ink" : "border-transparent text-muted hover:text-ink"}`}
              >
                {k === "coming" ? t("columns.coming") : tr("title")}
                <span className="num ms-2 text-[13px] text-muted">
                  {n(k === "coming" ? columns.coming.length : reminderCount)}
                </span>
              </Link>
            ))}
          </nav>
          {tab === "coming" && (
            <Card bodyClassName="">
              {columns.coming.length === 0 ? (
                <EmptyRow>{appointments.length === 0 ? t("emptyTitle") : t("columnEmpty")}</EmptyRow>
              ) : (
                <ul className="divide-y divide-line-soft">
                  {columns.coming.map((a, i) => {
                    const unconfirmed =
                      a.status === "booked" && a.startsAt.getTime() - now.getTime() < 24 * 3_600_000;
                    return (
                      <li
                        key={a.id}
                        className="grid min-h-16 grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-x-4 px-5 py-3 hover:bg-surface-3"
                      >
                        <span className="num text-[16px] font-medium">{formatTime(a.startsAt, locale)}</span>
                        <div className="min-w-0">
                          <p className="flex items-center gap-2">
                            <Link
                              href={`/patients?p=${a.patient.id}`}
                              className="truncate text-[16px] font-medium hover:underline"
                            >
                              {name(a)}
                            </Link>
                            {a.patient.allergies.length > 0 && (
                              <span className="shrink-0 rounded-chip bg-red-bg px-2 py-0.5 text-[13px] text-red-text">
                                {ta("allergyShort")}
                              </span>
                            )}
                          </p>
                          <p className="truncate text-[14px] text-muted">
                            {service(a)} · {doctor(a.practitionerId)}
                            {unconfirmed && <span className="text-amber-text"> · {t("unconfirmed")}</span>}
                          </p>
                        </div>
                        {canFlow[a.practitionerId] && (
                          <div className="flex items-center gap-2">
                            {a.status === "booked" && <ConfirmButton id={a.id} className={quiet} />}
                            {/* One filled action: the next visit. The rest stay outlined. */}
                            <FlowButton id={a.id} kind="arrive" className={i === 0 ? primary : secondary} />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          )}
          {tab === "reminders" && reminders}
        </div>

        {/* Rail: who is in the building right now, in the order the visit moves. */}
        <aside
          aria-label={t("queue")}
          className="flex min-w-0 flex-col gap-4 col-span-2 max-lg:order-1 lg:col-span-4"
        >
          <Card
            title={t("queue")}
            count={n(inQueue)}
            aside={
              longestWait && (
                <span className={`num ${longestWait.amber ? "font-medium text-amber-text" : "text-muted"}`}>
                  {t("longestWait")} {t("minutesShort", { n: n(longestWait.minutes) })}
                </span>
              )
            }
          >
            {inQueue === 0 && <EmptyRow>{t("queueEmpty")}</EmptyRow>}
            <QueueGroup title={t("columns.waiting")} rows={columns.waiting} tint>
              {(a) => {
                const first = columns.waiting[0]?.id === a.id;
                const wait = waitingMinutes(a.arrivedAt, now);
                const amber = wait > DEFAULT_AMBER_MIN;
                return (
                  <QueueRow
                    key={a.id}
                    a={a}
                    name={name(a)}
                    sub={`${service(a)} · ${doctor(a.practitionerId)}`}
                    status={
                      <span className={`num ${amber ? "font-medium text-amber-text" : "text-muted"}`}>
                        {t("waiting", { n: n(wait) })}
                      </span>
                    }
                  >
                    {canFlow[a.practitionerId] && (
                      <FlowButton id={a.id} kind="call_in" className={first ? primary : secondary} />
                    )}
                  </QueueRow>
                );
              }}
            </QueueGroup>
            <QueueGroup title={t("columns.withDoctor")} rows={columns.withDoctor}>
              {(a) => (
                <QueueRow
                  key={a.id}
                  a={a}
                  name={name(a)}
                  sub={`${service(a)} · ${doctor(a.practitionerId)}`}
                  status={<span className="text-brand">●</span>}
                >
                  {canFlow[a.practitionerId] && (
                    <FlowButton id={a.id} kind="end_session" className={secondary} />
                  )}
                </QueueRow>
              )}
            </QueueGroup>
            <QueueGroup title={t("columns.toPay")} rows={columns.toPay}>
              {(a) => (
                <QueueRow key={a.id} a={a} name={name(a)} sub={`${service(a)} · ${doctor(a.practitionerId)}`}>
                  {canWalkIn && <BookNextButton patient={a.patient} className={quiet} short />}
                  {canCollect && (
                    <CollectDialog
                      patientId={a.patient.id}
                      triggerClassName={`${action} bg-solid text-white hover:bg-solid-hover`}
                      label={t("actions.collect")}
                    />
                  )}
                </QueueRow>
              )}
            </QueueGroup>
          </Card>
        </aside>
      </div>
    </Page>
  );
}

function EmptyRow({ children }: { children: ReactNode }) {
  return <p className="px-5 py-6 text-[14px] text-muted">{children}</p>;
}

/** One state in the queue: a quiet heading with a count, then its rows. Hidden when empty. */
function QueueGroup({
  title,
  rows,
  tint,
  children,
}: {
  title: string;
  rows: AppointmentView[];
  tint?: boolean;
  children: (a: AppointmentView) => ReactNode;
}) {
  if (rows.length === 0) return null;
  return (
    <div className={`border-b border-line-soft last:border-b-0 ${tint ? "bg-amber-bg" : ""}`}>
      <h3 className="flex items-center gap-2 px-5 pt-4 text-[14px] font-medium text-muted">
        {title}
        <span className="num">{rows.length}</span>
      </h3>
      <ul className="pb-2">{rows.map(children)}</ul>
    </div>
  );
}

function QueueRow({
  a,
  name,
  sub,
  status,
  children,
}: {
  a: AppointmentView;
  name: string;
  sub: string;
  status?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className="flex min-h-14 items-center gap-3 px-5 py-2">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2">
          <Link
            href={`/patients?p=${a.patient.id}`}
            className="truncate text-[16px] font-medium hover:underline"
          >
            {name}
          </Link>
          {a.patient.allergies.length > 0 && (
            <span
              className="size-2 shrink-0 rounded-full bg-red-fill"
              title={a.patient.allergies.join("، ")}
            />
          )}
        </p>
        <p className="truncate text-[14px] text-muted">
          {sub}
          {status && <> · {status}</>}
        </p>
      </div>
      {children}
    </li>
  );
}

/** Pixels per hour: wide enough that a 30-minute visit is readable. The card scrolls sideways when it must. */
const HOUR_PX = 104;

/** Doctors on an hour scale: finished grey, current brand, upcoming outlined, a black now-line. */
async function Schedule({
  dateKey,
  now,
  appointments,
  practitioners,
  ranges,
  locale,
}: Pick<Props, "dateKey" | "now" | "appointments" | "practitioners" | "ranges" | "locale">) {
  const t = await getTranslations("Today");
  const ta = await getTranslations("Appointments");
  if (practitioners.length === 0) return null;
  const dayStart = dayBounds(dateKey).start.getTime();
  const min = (d: Date) => Math.round((d.getTime() - dayStart) / 60_000);
  const all = appointments.flatMap((a) => [min(a.startsAt), min(a.endsAt)]);
  // The visible day is the opening hours (plus anything booked outside them), not a fixed 8 to 6.
  const opens = ranges.map(([s]) => parseHm(s));
  const closes = ranges.map(([, e]) => parseHm(e));
  const first = Math.floor(Math.min(...(opens.length ? opens : [9 * 60]), ...all) / 60) * 60;
  const last = Math.min(
    24 * 60,
    Math.ceil(Math.max(...(closes.length ? closes : [17 * 60]), ...all) / 60) * 60,
  );
  const hours = Array.from({ length: (last - first) / 60 }, (_, i) => first / 60 + i);
  const px = (m: number) => ((m - first) / 60) * HOUR_PX;
  const trackWidth = ((last - first) / 60) * HOUR_PX;
  const nowMin = min(now);
  const label = (a: AppointmentView) =>
    locale === "en" && a.patient.nameEn ? a.patient.nameEn : a.patient.nameAr;
  // One line per doctor: who they are with now, or what is next.
  const statusLine = (mine: AppointmentView[]) => {
    const current = mine.find((a) => a.status === "in_session");
    if (current) return t("nowWith", { name: label(current) });
    const next = mine.find(
      (a) => (a.status === "booked" || a.status === "confirmed" || a.status === "arrived") && a.endsAt > now,
    );
    return next ? t("nextAt", { time: formatTime(next.startsAt, locale) }) : t("noMoreToday");
  };
  const labelCol = "sticky start-0 z-20 w-28 shrink-0 border-e border-line-soft bg-surface pe-3 sm:w-40";

  return (
    <Card title={t("timeline")} label={t("timeline")} bodyClassName="py-2">
      {/* The same data as text, for screen readers. */}
      <ul className="sr-only">
        {appointments.map((a) => (
          <li key={a.id}>
            {formatTime(a.startsAt, locale)} {label(a)},{" "}
            {practitioners.find((p) => p.memberId === a.practitionerId)?.name}, {ta(`status.${a.status}`)}
          </li>
        ))}
      </ul>
      <ScrollToNow className="overflow-x-auto">
        <div aria-hidden className="w-max min-w-full px-5">
          {/* Hour scale */}
          <div className="flex">
            <div className={`${labelCol} h-8`} />
            <div className="relative h-8" style={{ width: trackWidth }}>
              {hours.map((h) => (
                <span
                  key={h}
                  className="num absolute top-1 -translate-x-1/2 text-[13px] text-muted rtl:translate-x-1/2"
                  style={{ insetInlineStart: px(h * 60) }}
                >
                  {formatNumber(h % 12 || 12, locale)}
                </span>
              ))}
            </div>
          </div>

          {practitioners.map((p) => {
            const mine = appointments.filter((a) => a.practitionerId === p.memberId);
            return (
              <div key={p.memberId} className="flex border-t border-line-soft py-2">
                <div className={`${labelCol} flex flex-col justify-center`}>
                  <p className="truncate text-[15px] font-medium">{p.name}</p>
                  <p className="truncate text-[13px] text-muted">{statusLine(mine)}</p>
                </div>
                <div className="relative h-16 rounded-control bg-surface-3" style={{ width: trackWidth }}>
                  {hours.slice(1).map((h) => (
                    <span
                      key={h}
                      className="absolute inset-y-0 w-px bg-line"
                      style={{ insetInlineStart: px(h * 60) }}
                    />
                  ))}
                  {mine.map((a) => {
                    const width = px(min(a.endsAt)) - px(min(a.startsAt)) - 2;
                    const style =
                      a.status === "completed"
                        ? "bg-done text-ink-2"
                        : a.status === "in_session"
                          ? "bg-brand text-white"
                          : a.status === "arrived"
                            ? "border-2 border-brand bg-surface text-ink"
                            : a.status === "no_show"
                              ? "border border-red-fill bg-red-bg text-red-text"
                              : "border border-line-strong bg-surface text-ink";
                    return (
                      <HoverCard key={a.id} tap content={<AppointmentCard appt={a} doctorName={p.name} />}>
                        <div
                          className={`absolute inset-y-1.5 overflow-hidden rounded-chip px-2 py-1 leading-tight ${style}`}
                          style={{ insetInlineStart: px(min(a.startsAt)) + 1, width }}
                        >
                          {width >= 60 ? (
                            <>
                              <span className="block truncate text-[14px] font-medium">{label(a)}</span>
                              <span className="num block truncate text-[12px] opacity-80">
                                {formatTime(a.startsAt, locale)}
                              </span>
                            </>
                          ) : (
                            <span className="num block text-[12px]">{formatTime(a.startsAt, locale)}</span>
                          )}
                        </div>
                      </HoverCard>
                    );
                  })}
                  {nowMin >= first && nowMin <= last && (
                    <span
                      data-now
                      className="absolute inset-y-0 z-10 w-0.5 bg-ink"
                      style={{ insetInlineStart: px(nowMin) }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </ScrollToNow>
    </Card>
  );
}
