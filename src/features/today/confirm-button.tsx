"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { confirmAppointmentAction } from "@/features/appointments/actions";
import { useRouter } from "@/i18n/navigation";

/** Staff confirm an appointment by hand (the patient replied or phoned). */
export function ConfirmButton({ id, className }: { id: string; className: string }) {
  const t = useTranslations("Today");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        className={className}
        onClick={() =>
          start(async () => {
            const res = await confirmAppointmentAction(id);
            if (res.ok) {
              setError(null);
              router.refresh();
            } else setError(t(`errors.${res.error}`));
          })
        }
      >
        {t("actions.confirm")}
      </button>
      {error && (
        <span role="alert" className="block text-[13px] text-red-text-2">
          {error}
        </span>
      )}
    </>
  );
}
