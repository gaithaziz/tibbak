"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { deletePatientAction } from "./actions";

/** Owner-only soft delete, behind a confirm step. */
export function DeletePatientButton({ id }: { id: string }) {
  const t = useTranslations("Patients");
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="text-[13px] text-red-text-2 hover:underline"
      >
        {t("delete.start")}
      </button>
    );
  }
  return (
    <div
      role="alertdialog"
      aria-label={t("delete.title")}
      className="rounded-card border border-line p-3 text-[13px]"
    >
      <p className="font-medium">{t("delete.title")}</p>
      <p className="mt-0.5 text-muted">{t("delete.body")}</p>
      {error && (
        <p role="alert" className="mt-1 text-red-text-2">
          {t("errors.unknown")}
        </p>
      )}
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const res = await deletePatientAction(id);
              if (res.ok) {
                router.push("/patients");
                router.refresh();
              } else setError(true);
            })
          }
          className="rounded-button bg-red-fill px-3 py-1.5 font-medium text-white disabled:opacity-60"
        >
          {t("delete.confirm")}
        </button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          className="rounded-button border border-line-strong px-3 py-1.5 font-medium hover:bg-surface-2"
        >
          {t("cancel")}
        </button>
      </div>
    </div>
  );
}
