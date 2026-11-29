"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import type { Locale } from "@/i18n/routing";
import { formatDate, formatFileNo, formatNumber, formatTime } from "@/lib/format";
import type { AppointmentView } from "./service";

const STATUS_TEXT: Partial<Record<AppointmentView["status"], string>> = {
  no_show: "text-red-text-2",
};

/** Everything about one appointment, for a hover card: who, what, when, with whom, and anything that needs care. */
export function AppointmentCard({ appt, doctorName }: { appt: AppointmentView; doctorName: string }) {
  const t = useTranslations("Appointments");
  const locale = useLocale() as Locale;
  // Fixed when the card first appears; the waiting time is a courtesy figure, not a clock.
  const [now] = useState(() => Date.now());
  const name = locale === "en" && appt.patient.nameEn ? appt.patient.nameEn : appt.patient.nameAr;
  const service = locale === "en" && appt.service.nameEn ? appt.service.nameEn : appt.service.nameAr;
  const minutes = Math.round((appt.endsAt.getTime() - appt.startsAt.getTime()) / 60_000);
  const waiting =
    appt.status === "arrived" && appt.arrivedAt
      ? Math.max(0, Math.floor((now - appt.arrivedAt.getTime()) / 60_000))
      : null;
  const unconfirmed = appt.status === "booked" && appt.startsAt.getTime() - now < 24 * 3_600_000;

  return (
    <div className="flex flex-col gap-2.5 text-[14px]">
      <div>
        <p className="text-[16px] font-semibold leading-snug">{name}</p>
        <p className="num text-[13px] text-muted">
          {t("fileNo")} {formatFileNo(appt.patient.fileNo, locale)}
        </p>
      </div>
      {appt.patient.allergies.length > 0 && (
        <p className="rounded-control bg-red-bg px-2.5 py-1.5 text-[13px] font-medium text-red-text">
          {t("allergy", { list: appt.patient.allergies.join("، ") })}
        </p>
      )}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-muted">{t("card.when")}</dt>
        <dd className="num">
          {formatDate(appt.startsAt, locale, { weekday: true, withYear: false })} ·{" "}
          {formatTime(appt.startsAt, locale)}–{formatTime(appt.endsAt, locale)}
        </dd>
        <dt className="text-muted">{t("card.service")}</dt>
        <dd>
          {service} · <span className="num">{t("minutes", { n: formatNumber(minutes, locale) })}</span>
        </dd>
        <dt className="text-muted">{t("card.doctor")}</dt>
        <dd>{doctorName}</dd>
        <dt className="text-muted">{t("statusLabel")}</dt>
        <dd className={STATUS_TEXT[appt.status] ?? ""}>
          {t(`status.${appt.status}`)}
          {unconfirmed && <span className="text-amber-text"> · {t("unconfirmed")}</span>}
          {waiting !== null && (
            <span className={`num ${waiting > 15 ? "text-amber-text" : ""}`}>
              {" "}
              · {t("card.waiting", { n: formatNumber(waiting, locale) })}
            </span>
          )}
        </dd>
      </dl>
      {appt.note && <p className="border-t border-line-soft pt-2 text-ink-2">{appt.note}</p>}
    </div>
  );
}

/** One day for the month view: the date, a count per state, and every appointment in time order. */
export function DayCard({
  dateLabel,
  items,
  doctors,
}: {
  dateLabel: string;
  items: AppointmentView[];
  doctors: Record<string, string>;
}) {
  const t = useTranslations("Appointments");
  const locale = useLocale() as Locale;
  const shown = items.slice(0, 10);
  const counts = items.reduce<Record<string, number>>(
    (acc, a) => ({ ...acc, [a.status]: (acc[a.status] ?? 0) + 1 }),
    {},
  );
  return (
    <div className="flex flex-col gap-2 text-[14px]">
      <p className="num text-[16px] font-semibold">{dateLabel}</p>
      {items.length === 0 ? (
        <p className="text-muted">{t("card.noneThisDay")}</p>
      ) : (
        <>
          <p className="text-[13px] text-muted">
            {Object.entries(counts)
              .map(
                ([status, n]) =>
                  `${t(`status.${status}`)} ${new Intl.NumberFormat(locale === "ar" ? "ar-JO-u-nu-arab" : "en-JO").format(n)}`,
              )
              .join(" · ")}
          </p>
          <ul className="flex flex-col divide-y divide-line-soft">
            {shown.map((a) => (
              <li key={a.id} className="flex items-baseline gap-2 py-1.5">
                <span className="num w-12 shrink-0 text-muted">{formatTime(a.startsAt, locale)}</span>
                <span className="min-w-0 flex-1">
                  <span
                    className={`block truncate font-medium ${a.status === "no_show" ? "text-red-text-2 line-through" : ""}`}
                  >
                    {locale === "en" && a.patient.nameEn ? a.patient.nameEn : a.patient.nameAr}
                    {a.patient.allergies.length > 0 && (
                      <span className="ms-1.5 text-[12px] text-red-text-2">●</span>
                    )}
                  </span>
                  <span className="block truncate text-[13px] text-muted">
                    {locale === "en" && a.service.nameEn ? a.service.nameEn : a.service.nameAr} ·{" "}
                    {doctors[a.practitionerId] ?? ""}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          {items.length > shown.length && (
            <p className="num text-[13px] text-muted">
              {t("more", { n: formatNumber(items.length - shown.length, locale) })}
            </p>
          )}
        </>
      )}
    </div>
  );
}
