"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { flowAction } from "@/features/appointments/actions";
import { useRouter } from "@/i18n/navigation";

export type FlowKind = "arrive" | "call_in" | "end_session";

/** The card's forward action. Server action, then a refresh (no full page reload). */
export function FlowButton({ id, kind, className }: { id: string; kind: FlowKind; className: string }) {
  const t = useTranslations("Today");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        className={className}
        onClick={() =>
          startTransition(async () => {
            const res = await flowAction(id, kind);
            if (res.ok) {
              setError(null);
              router.refresh();
            } else setError(t(`errors.${res.error}`));
          })
        }
      >
        {t(`actions.${kind}`)}
      </button>
      {error && (
        <span role="alert" className="block text-[12px] text-red-text-2">
          {error}
        </span>
      )}
    </>
  );
}

/** Collect payment arrives with billing; until then the button explains itself. */
export function CollectPlaceholder({ className }: { className: string }) {
  const t = useTranslations("Today");
  return (
    <button
      type="button"
      disabled
      title={t("collectSoon")}
      aria-describedby={undefined}
      className={`${className} opacity-50`}
    >
      {t("actions.collect")}
    </button>
  );
}
