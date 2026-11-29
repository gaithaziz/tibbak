import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { formatDate, formatTime } from "@/lib/format";
import { SendLink } from "./send-link";
import type { ReminderRow } from "./service";
import { whatsappLink } from "./template";

/** «تذكيرات للإرسال»: tomorrow's appointments with a ready-to-send WhatsApp message (manual mode). */
export async function RemindersToSend({
  rows,
  clinicNameAr,
  locale,
}: {
  rows: ReminderRow[];
  clinicNameAr: string;
  locale: Locale;
}) {
  const t = await getTranslations("Reminders");
  // Patients get the message in Arabic whatever language the staff use.
  const ta = await getTranslations({ locale: "ar", namespace: "Reminders" });
  const pending = rows.filter((r) => r.status === "pending_manual").length;

  return (
    <section aria-label={t("title")} className="mt-10 max-w-3xl">
      <h2 className="mb-3 flex items-baseline gap-2 text-[16px] font-semibold">
        {t("title")}
        <span className="num text-[14px] font-normal text-muted">{pending}</span>
      </h2>
      {rows.length === 0 ? (
        <p className="text-[14px] text-muted">{t("empty")}</p>
      ) : (
        <ul className="divide-y divide-line-soft rounded-card border border-line">
          {rows.map((r) => {
            const text = ta("template", {
              patient: r.patient.nameAr,
              clinic: clinicNameAr,
              doctor: r.doctorName,
              date: formatDate(r.startsAt, "ar"),
              time: formatTime(r.startsAt, "ar", { suffix: true }),
            });
            const sent = r.status === "sent_manual";
            return (
              <li
                key={r.id}
                className="grid min-h-16 grid-cols-[4rem_minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-3"
              >
                <span className="num text-[16px] font-medium">{formatTime(r.startsAt, locale)}</span>
                <div className="min-w-0">
                  <p className="truncate text-[16px] font-medium">
                    {locale === "en" && r.patient.nameEn ? r.patient.nameEn : r.patient.nameAr}
                  </p>
                  <p className="truncate text-[14px] text-muted">
                    {r.serviceName} ·{" "}
                    <span className={r.appointmentStatus === "booked" ? "text-amber-text" : ""}>
                      {r.appointmentStatus === "booked" ? t("unconfirmed") : t("confirmed")}
                    </span>
                  </p>
                </div>
                {sent ? (
                  <span className="text-[14px] text-muted">✓ {t("sent")}</span>
                ) : (
                  <SendLink
                    id={r.id}
                    href={whatsappLink(r.patient.phone, text)}
                    label={t("send")}
                    className="inline-flex items-center rounded-button border border-wa-line bg-wa-bg px-3 py-2 text-[14px] font-medium text-wa-text hover:bg-[#E3F3EA]"
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
