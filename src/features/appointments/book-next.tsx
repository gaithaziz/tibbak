"use client";

import { useTranslations } from "next-intl";
import { OPEN_EVENT, type OpenDetail } from "./new-appointment";
import type { PatientHit } from "./service";

/**
 * «حجز الموعد القادم»: opens the booking dialog with this patient already chosen, so reception books the next visit
 * at checkout without searching again. The dialog itself lives in the staff shell (shown to booking roles only).
 */
export function BookNextButton({
  patient,
  className,
  short = false,
}: {
  patient: PatientHit;
  className: string;
  /** The narrow label, for the Today queue. */
  short?: boolean;
}) {
  const t = useTranslations("Appointments.new");
  return (
    <button
      type="button"
      className={className}
      title={short ? t("bookNext") : undefined}
      onClick={() => window.dispatchEvent(new CustomEvent<OpenDetail>(OPEN_EVENT, { detail: { patient } }))}
    >
      {t(short ? "bookNextShort" : "bookNext")}
    </button>
  );
}
