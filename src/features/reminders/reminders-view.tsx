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
    <section aria-label={t("title")} className="mt-8">
      <h2 className="mb-3 flex items-baseline gap-2 text-[14px] font-semibold">
        {t("title")}
        <span className="num text-[13px] font-normal text-muted">{pending}</span>
      </h2>
      {rows.length === 0 ? (
        <p className="text-[13px] text-muted">{t("empty")}</p>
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
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
                <span className="num w-16 text-[14px]">{formatTime(r.startsAt, locale)}</span>
                <span className="flex-1 text-[15px] font-medium">
                  {locale === "en" && r.patient.nameEn ? r.patient.nameEn : r.patient.nameAr}
                </span>
                <span className="text-[13px] text-muted">{r.serviceName}</span>
                <span
                  className={`text-[13px] ${r.appointmentStatus === "booked" ? "text-amber-text" : "text-muted"}`}
                >
                  {r.appointmentStatus === "booked" ? t("unconfirmed") : t("confirmed")}
                </span>
                {sent ? (
                  <span className="text-[13px] text-muted">✓ {t("sent")}</span>
                ) : (
                  <SendLink
                    id={r.id}
                    href={whatsappLink(r.patient.phone, text)}
                    label={t("send")}
                    className="rounded-button border border-wa-line bg-wa-bg px-3 py-1.5 text-[13px] font-medium text-wa-text"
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
