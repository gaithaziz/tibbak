import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { formatAge, formatDate, formatFileNo, formatPhone } from "@/lib/format";
import type { patients } from "@/server/db/schema";

type PatientRow = typeof patients.$inferSelect;

/**
 * The record's «البيانات» tab (docs/DESIGN.md › Patient record): every detail the patient form holds, in one list, with
 * the edit button on top. Empty fields show «—» so it is clear what is still missing.
 */
export async function PatientDetails({
  patient,
  treatingName,
  editButton,
  locale,
  now,
}: {
  patient: PatientRow;
  treatingName: string | null;
  /** The same edit form as the patients panel; null when this person can't edit patients. */
  editButton: ReactNode;
  locale: Locale;
  now: Date;
}) {
  const t = await getTranslations("PatientDetails");
  const tp = await getTranslations("Patients");
  const none = <span className="text-muted">—</span>;
  const list = (items: string[]) => (items.length ? items.join("، ") : none);
  const e = patient.emergencyContact;

  const rows: { label: string; value: ReactNode }[] = [
    { label: t("fileNo"), value: <span className="num">{formatFileNo(patient.fileNo, locale)}</span> },
    { label: t("nameAr"), value: patient.nameAr },
    { label: t("nameEn"), value: patient.nameEn ? <span dir="ltr">{patient.nameEn}</span> : none },
    {
      label: tp("phone"),
      value: (
        <span dir="ltr" className="num">
          {formatPhone(patient.phone)}
        </span>
      ),
    },
    { label: tp("sex"), value: patient.sex ? tp(patient.sex) : none },
    {
      label: tp("dob"),
      value: patient.dob ? (
        <span className="num">
          {formatDate(new Date(`${patient.dob}T12:00:00Z`), locale)} · {formatAge(patient.dob, now, locale)}
        </span>
      ) : (
        none
      ),
    },
    { label: tp("treating"), value: treatingName ?? none },
    { label: tp("insurance"), value: patient.insurance ?? none },
    {
      label: tp("emergency"),
      value: e ? (
        <span>
          {[e.name, e.relation].filter(Boolean).join(" · ")}{" "}
          {e.phone && (
            <span dir="ltr" className="num">
              {formatPhone(e.phone)}
            </span>
          )}
        </span>
      ) : (
        none
      ),
    },
    {
      label: tp("allergies"),
      value: patient.alerts.allergies.length ? (
        <span className="font-medium text-red-text">{patient.alerts.allergies.join("، ")}</span>
      ) : (
        none
      ),
    },
    { label: tp("conditions"), value: list(patient.alerts.conditions) },
    { label: tp("medications"), value: list(patient.alerts.medications) },
    { label: t("whatsapp"), value: patient.whatsappOptIn ? t("yes") : t("no") },
    { label: t("registered"), value: <span className="num">{formatDate(patient.createdAt, locale)}</span> },
  ];

  return (
    <section aria-labelledby="patient-details" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="patient-details" className="text-[16px] font-semibold">
          {t("title")}
        </h2>
        {editButton}
      </div>
      <dl className="divide-y divide-line-soft rounded-card border border-line bg-surface text-[15px]">
        {rows.map(({ label, value }) => (
          <div key={label} className="grid gap-x-4 gap-y-0.5 px-4 py-2.5 sm:grid-cols-[12rem_1fr]">
            <dt className="text-[14px] text-muted">{label}</dt>
            <dd className="min-w-0 break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
