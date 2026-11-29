import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { Page, PageHeader } from "@/components/ui/page";
import { SegmentedBar } from "@/components/ui/segmented-bar";
import type { AppointmentView, PractitionerOption } from "@/features/appointments/service";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { formatDate, formatMoney, formatNumber, formatTime } from "@/lib/format";
import { dayBounds, parseHm } from "@/lib/tz";
import { AutoRefresh } from "./auto-refresh";
import { CollectDialog } from "@/features/billing/collect-dialog";
import { ConfirmButton } from "./confirm-button";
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
  /** «تذكيرات للإرسال», a card under the schedule. */
  reminders?: ReactNode;
  locale: Locale;
};

const action = "inline-flex min-h-9 items-center rounded-button px-3.5 text-[14px] font-medium";
const primary = `${action} bg-brand text-white hover:bg-brand-hover`;
const secondary = `${action} border border-line-strong hover:bg-surface-2`;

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
  reminders,
  locale,
}: Props) {
  const t = await getTranslations("Today");
  const ta = await getTranslations("Appointments");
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
      <PageHeader title={t("title")} meta={formatDate(now, locale, { weekday: true })} />

      {/* Numbers first: the day at a glance (docs/DESIGN.md: dashboards open with visuals, not sentences). */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card label={t("summary")} className="p-5 lg:col-span-6">
          <div className="mb-4 flex items-baseline gap-2">
            <span className="num text-[30px] font-semibold leading-none">{n(counts.total)}</span>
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
                className: "bg-ink-2 text-white",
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
        </Card>
        <Card className={`p-5 ${collected === null ? "lg:col-span-6" : "lg:col-span-3"}`}>
          <p className="text-[14px] text-muted">{t("firstFree")}</p>
          <p className="num mt-2 text-[30px] font-semibold leading-none">
            {firstFree ? formatTime(firstFree.start, locale) : "—"}
          </p>
          <p className="mt-2 truncate text-[14px] text-muted">
            {firstFree ? doctor(firstFree.practitionerId) : t("noFree")}
          </p>
        </Card>
        {collected !== null && (
          <Card className="p-5 lg:col-span-3">
            <p className="text-[14px] text-muted">{t("collectedToday")}</p>
            <p className="num mt-2 whitespace-nowrap text-[30px] font-semibold leading-none">
              {formatMoney(collected, locale)}
            </p>
            <p className="mt-2 text-[14px] text-muted">{t("toPayCount", { n: n(columns.toPay.length) })}</p>
          </Card>
        )}

        {/* Main column: the schedule is the one rich moment on the page. */}
        <div className="flex min-w-0 flex-col gap-4 max-lg:order-2 lg:col-span-8">
          <Schedule
            dateKey={dateKey}
            now={now}
            appointments={appointments}
            practitioners={practitioners}
            ranges={ranges}
            locale={locale}
          />

          <Card title={t("columns.coming")} count={n(columns.coming.length)} bodyClassName="">
            {columns.coming.length === 0 ? (
              <EmptyRow>{appointments.length === 0 ? t("emptyTitle") : t("columnEmpty")}</EmptyRow>
            ) : (
              <ul className="divide-y divide-line-soft">
                {columns.coming.map((a) => {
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
                          {a.status === "booked" && <ConfirmButton id={a.id} className={secondary} />}
                          <FlowButton id={a.id} kind="arrive" className={primary} />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {reminders}
        </div>

        {/* Rail: who is in the building right now, in the order the visit moves. */}
        <aside aria-label={t("queue")} className="flex min-w-0 flex-col gap-4 max-lg:order-1 lg:col-span-4">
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
                    {canFlow[a.practitionerId] && <FlowButton id={a.id} kind="call_in" className={primary} />}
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
                  {canCollect && (
                    <CollectDialog
                      patientId={a.patient.id}
                      triggerClassName={`${action} bg-ink text-white hover:bg-ink-2`}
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
    <div className={`border-b border-line-soft last:border-b-0 ${tint ? "bg-[#FFFBF2]" : ""}`}>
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
    <li className="flex min-h-16 items-center gap-3 px-5 py-2.5">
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
        <p className="truncate text-[14px] text-muted">{sub}</p>
        {status && <p className="text-[14px]">{status}</p>}
      </div>
      {children}
    </li>
  );
}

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
  const first = Math.floor(Math.min(...ranges.map(([s]) => parseHm(s)), ...all, 8 * 60) / 60) * 60;
  const last = Math.min(
    24 * 60,
    Math.ceil(Math.max(...ranges.map(([, e]) => parseHm(e)), ...all, 18 * 60) / 60) * 60,
  );
  const span = last - first;
  const pct = (m: number) => `${((m - first) / span) * 100}%`;
  const nowMin = min(now);
  const hours = Array.from({ length: (last - first) / 60 + 1 }, (_, i) => first / 60 + i);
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

  return (
    <Card title={t("timeline")} label={t("timeline")} bodyClassName="px-5 pb-5 pt-4">
      {/* The same data as text, for screen readers. */}
      <ul className="sr-only">
        {appointments.map((a) => (
          <li key={a.id}>
            {formatTime(a.startsAt, locale)} {label(a)},{" "}
            {practitioners.find((p) => p.memberId === a.practitionerId)?.name}, {ta(`status.${a.status}`)}
          </li>
        ))}
      </ul>
      <div aria-hidden className="flex flex-col gap-2">
        <div className="flex items-end gap-4">
          <span className="hidden w-40 shrink-0 sm:block" />
          <div className="relative h-5 flex-1">
            {hours.slice(0, -1).map((h) => (
              <span
                key={h}
                className="num absolute text-[13px] text-muted"
                style={{ insetInlineStart: pct(h * 60) }}
              >
                {formatNumber(h % 12 || 12, locale)}
              </span>
            ))}
          </div>
        </div>
        {practitioners.map((p) => {
          const mine = appointments.filter((a) => a.practitionerId === p.memberId);
          return (
            <div key={p.memberId} className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-4">
              <div className="sm:w-40 sm:shrink-0">
                <p className="truncate text-[14px] font-medium">{p.name}</p>
                <p className="truncate text-[13px] text-muted">{statusLine(mine)}</p>
              </div>
              <div className="relative h-14 w-full rounded-control bg-surface-3 sm:flex-1">
                {hours.slice(1, -1).map((h) => (
                  <span
                    key={h}
                    className="absolute inset-y-0 w-px bg-line-soft"
                    style={{ insetInlineStart: pct(h * 60) }}
                  />
                ))}
                {mine.map((a) => {
                  const style =
                    a.status === "completed"
                      ? "bg-[#E6E3DD] text-ink-2"
                      : a.status === "in_session"
                        ? "bg-brand text-white"
                        : a.status === "arrived"
                          ? "border-2 border-brand bg-surface text-ink"
                          : a.status === "no_show"
                            ? "border border-red-fill bg-red-bg text-red-text"
                            : "border border-line-strong bg-surface text-ink";
                  return (
                    <div
                      key={a.id}
                      title={`${formatTime(a.startsAt, locale)} ${label(a)}`}
                      className={`absolute inset-y-1.5 overflow-hidden rounded-chip px-2 py-1 text-[13px] leading-tight ${style}`}
                      style={{
                        insetInlineStart: pct(min(a.startsAt)),
                        width: `${((min(a.endsAt) - min(a.startsAt)) / span) * 100}%`,
                      }}
                    >
                      {((min(a.endsAt) - min(a.startsAt)) / span) * 100 >= 9 && (
                        <span className="block truncate font-medium">{label(a)}</span>
                      )}
                    </div>
                  );
                })}
                {nowMin >= first && nowMin <= last && (
                  <span
                    className="absolute inset-y-0 z-10 w-0.5 bg-ink"
                    style={{ insetInlineStart: pct(nowMin) }}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
