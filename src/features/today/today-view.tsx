import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { Page, PageHeader } from "@/components/ui/page";
import { SegmentedBar } from "@/components/ui/segmented-bar";
import type { AppointmentView, PractitionerOption } from "@/features/appointments/service";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { formatDate, formatMoney, formatNumber, formatTime } from "@/lib/format";
import { dayBounds, parseHm } from "@/lib/tz";
import { AutoRefresh } from "./auto-refresh";
import { CollectDialog } from "@/features/billing/collect-dialog";
import { FlowButton, type FlowKind } from "./flow-button";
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
  /** «تذكيرات للإرسال», rendered between the flow and the timeline. */
  reminders?: ReactNode;
  locale: Locale;
};

const button = "rounded-button px-3 py-1.5 text-[14px] font-medium";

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

  const columnDefs: {
    key: keyof typeof columns;
    title: string;
    tint?: string;
    kind: FlowKind | "collect";
  }[] = [
    { key: "coming", title: t("columns.coming"), kind: "arrive" },
    { key: "waiting", title: t("columns.waiting"), tint: "bg-[#FFFBF2]", kind: "call_in" },
    { key: "withDoctor", title: t("columns.withDoctor"), kind: "end_session" },
    { key: "toPay", title: t("columns.toPay"), kind: "collect" },
  ];

  return (
    <Page>
      <AutoRefresh />
      <PageHeader title={t("title")} meta={formatDate(now, locale, { weekday: true })} />

      <section
        aria-label={t("summary")}
        className="grid items-start gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_auto]"
      >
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
        <dl className="grid grid-cols-3 sm:flex">
          <div className="min-w-0 sm:w-40">
            <dt className="text-[14px] text-muted">{t("longestWait")}</dt>
            <dd
              className={`num mt-1 whitespace-nowrap text-[22px] font-semibold leading-tight sm:text-[26px] ${longestWait?.amber ? "text-amber-text" : ""}`}
            >
              {longestWait ? t("minutesShort", { n: n(longestWait.minutes) }) : "—"}
            </dd>
          </div>
          <div className="min-w-0 border-s border-line ps-4 sm:w-40 sm:ps-6">
            <dt className="text-[14px] text-muted">{t("firstFree")}</dt>
            <dd className="num mt-1 whitespace-nowrap text-[22px] font-semibold leading-tight sm:text-[26px]">
              {firstFree ? formatTime(firstFree.start, locale) : "—"}
            </dd>
            {firstFree && (
              <p className="mt-0.5 truncate text-[14px] text-muted">{doctor(firstFree.practitionerId)}</p>
            )}
          </div>
          {collected !== null && (
            <div className="min-w-0 border-s border-line ps-4 sm:w-48 sm:ps-6">
              <dt className="text-[14px] text-muted">{t("collectedToday")}</dt>
              <dd className="num mt-1 whitespace-nowrap text-[22px] font-semibold leading-tight sm:text-[26px]">
                {formatMoney(collected, locale)}
              </dd>
            </div>
          )}
        </dl>
      </section>

      {appointments.length === 0 ? (
        <div className="mt-16 text-center">
          <h2 className="text-[18px] font-semibold">{t("emptyTitle")}</h2>
          <p className="mt-1 text-muted">{t("emptyBody")}</p>
          <Link
            href="/calendar"
            className="mt-4 inline-block rounded-button border border-line-strong px-4 py-2 font-medium hover:bg-surface-2"
          >
            {t("openCalendar")}
          </Link>
        </div>
      ) : (
        <section aria-label={t("flow")} className="mt-8 grid items-start gap-4 md:grid-cols-2 xl:grid-cols-4">
          {columnDefs.map((col) => (
            <div key={col.key} className={`rounded-card border border-line ${col.tint ?? ""}`}>
              <h2 className="flex items-center justify-between border-b border-line px-4 py-3 text-[15px] font-semibold">
                {col.title}
                <span className="num text-[14px] font-normal text-muted">{n(columns[col.key].length)}</span>
              </h2>
              <ul className="flex flex-col divide-y divide-line-soft">
                {columns[col.key].length === 0 && (
                  <li className="px-4 py-5 text-[14px] text-faint">{t("columnEmpty")}</li>
                )}
                {columns[col.key].map((a) => {
                  const wait = a.status === "arrived" ? waitingMinutes(a.arrivedAt, now) : null;
                  const amber = wait !== null && wait > DEFAULT_AMBER_MIN;
                  const showAction = longestWait?.id === a.id;
                  const allowed = canFlow[a.practitionerId] === true;
                  const reveal = showAction
                    ? ""
                    : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100";
                  return (
                    <li key={a.id} className="group flex flex-col gap-1.5 px-4 py-3">
                      <div className="flex items-baseline gap-2">
                        <Link
                          href={`/patients?p=${a.patient.id}`}
                          className="flex-1 truncate text-[16px] font-medium hover:underline"
                        >
                          {locale === "en" && a.patient.nameEn ? a.patient.nameEn : a.patient.nameAr}
                        </Link>
                        <span className="num text-[13px] text-muted">{formatTime(a.startsAt, locale)}</span>
                      </div>
                      <p className="truncate text-[14px] text-muted">
                        {locale === "en" && a.service.nameEn ? a.service.nameEn : a.service.nameAr} ·{" "}
                        {doctor(a.practitionerId)}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        {a.patient.allergies.length > 0 && (
                          <span className="rounded-chip bg-red-bg px-2 py-0.5 text-[13px] text-red-text">
                            {ta("allergy", { list: a.patient.allergies.join("، ") })}
                          </span>
                        )}
                        {wait !== null && (
                          <span
                            className={`num text-[13px] ${amber ? "font-medium text-amber-text" : "text-muted"}`}
                          >
                            {t("waiting", { n: n(wait) })}
                          </span>
                        )}
                        {a.status === "booked" && a.startsAt.getTime() - now.getTime() < 24 * 3_600_000 && (
                          <span className="text-[13px] text-amber-text">{t("unconfirmed")}</span>
                        )}
                        <span className={`ms-auto ${allowed || canCollect ? reveal : ""}`}>
                          {canCollect && col.kind === "collect" && (
                            <CollectDialog
                              patientId={a.patient.id}
                              triggerClassName={`${button} bg-ink text-white`}
                              label={t("actions.collect")}
                            />
                          )}
                          {allowed && col.kind !== "collect" && (
                            <FlowButton
                              id={a.id}
                              kind={col.kind}
                              className={`${button} ${col.kind === "end_session" ? "border border-line-strong hover:bg-surface-2" : "bg-brand text-white hover:bg-brand-hover"}`}
                            />
                          )}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
      )}

      {reminders}

      <Timeline
        dateKey={dateKey}
        now={now}
        appointments={appointments}
        practitioners={practitioners}
        ranges={ranges}
        locale={locale}
      />
    </Page>
  );
}

/** Doctors on an hour scale: done grey, current brand, upcoming outlined, black now-line. */
async function Timeline({
  dateKey,
  now,
  appointments,
  practitioners,
  ranges,
  locale,
}: Pick<Props, "dateKey" | "now" | "appointments" | "practitioners" | "ranges" | "locale">) {
  const t = await getTranslations("Today");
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

  return (
    <section aria-label={t("timeline")} className="mt-10">
      <h2 className="mb-3 text-[16px] font-semibold">{t("timeline")}</h2>
      <div className="flex flex-col gap-2">
        {practitioners.map((p) => (
          <div key={p.memberId} className="flex items-center gap-3">
            <span className="w-32 shrink-0 truncate text-[14px]">{p.name}</span>
            <div className="relative h-8 flex-1 rounded-chip bg-surface-3">
              {appointments
                .filter((a) => a.practitionerId === p.memberId)
                .map((a) => {
                  const style =
                    a.status === "completed"
                      ? "bg-[#E6E3DD]"
                      : a.status === "in_session"
                        ? "bg-brand"
                        : a.status === "no_show"
                          ? "bg-red-bg border border-red-fill"
                          : "border border-line-strong bg-surface";
                  return (
                    <div
                      key={a.id}
                      title={`${formatTime(a.startsAt, locale)} ${a.patient.nameAr}`}
                      className={`absolute inset-y-1 rounded-chip ${style}`}
                      style={{
                        insetInlineStart: pct(min(a.startsAt)),
                        width: `${((min(a.endsAt) - min(a.startsAt)) / span) * 100}%`,
                      }}
                    />
                  );
                })}
              {nowMin >= first && nowMin <= last && (
                <div
                  aria-hidden
                  className="absolute inset-y-0 w-0.5 bg-ink"
                  style={{ insetInlineStart: pct(nowMin) }}
                />
              )}
            </div>
          </div>
        ))}
        <div className="flex items-center gap-3">
          <span className="w-32 shrink-0" />
          <div className="relative h-4 flex-1" aria-hidden>
            {hours.slice(0, -1).map((h) => (
              <span
                key={h}
                className="num absolute text-[12px] text-faint"
                style={{ insetInlineStart: pct(h * 60) }}
              >
                {formatNumber(h % 12 || 12, locale)}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
