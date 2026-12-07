"use client";

import { useTranslations } from "next-intl";
import { useId, useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { deleteReceiptAction } from "./actions";

/**
 * Delete a receipt (`payments.delete`, owners by default). Two ways: the bills it paid go back to unpaid (the patient
 * owes that money again), or the bills go away with it (the patient owes nothing). Needs a reason; audited.
 * `afterHref`: where to go when the receipt page itself no longer exists; omitted, the list just refreshes.
 */
export function DeleteReceiptButton({
  paymentId,
  canDeleteWithBill,
  afterHref,
  className,
}: {
  paymentId: string;
  canDeleteWithBill: boolean;
  afterHref?: string;
  className?: string;
}) {
  const t = useTranslations("Billing.deleteReceipt");
  const router = useRouter();
  const name = useId();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"reopen" | "with_bill">("reopen");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={className ?? "font-medium text-red-text-2 hover:underline"}
      >
        {t("start")}
      </button>
    );
  }
  const options = [
    { value: "reopen", title: t("reopen"), hint: t("reopenHint"), disabled: false },
    {
      value: "with_bill",
      title: t("withBill"),
      hint: canDeleteWithBill ? t("withBillHint") : t("withBillBlocked"),
      disabled: !canDeleteWithBill,
    },
  ] as const;
  return (
    <form
      className="mt-2 flex w-full flex-col gap-3 rounded-card border border-line p-3 text-[14px]"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await deleteReceiptAction({ paymentId, mode, reason });
          if (!res.ok) return setError(t(`errors.${res.error}`));
          if (afterHref) router.push(afterHref);
          else {
            setOpen(false);
            router.refresh();
          }
        });
      }}
    >
      <p className="font-medium">{t("title")}</p>
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">{t("title")}</legend>
        {options.map((o) => (
          <label
            key={o.value}
            className={`flex items-start gap-2 rounded-button border border-line-strong p-2.5 ${o.disabled ? "opacity-60" : "cursor-pointer hover:bg-surface-2"}`}
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={mode === o.value}
              disabled={o.disabled}
              onChange={() => setMode(o.value)}
              className="mt-1"
            />
            <span>
              <span className="block font-medium">{o.title}</span>
              <span className="block text-[13px] text-muted">{o.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={200}
        aria-label={t("reason")}
        placeholder={t("reason")}
        className="rounded-button border border-line-strong px-3 py-2 focus:border-brand"
      />
      <p className="text-[13px] text-muted">{t("note")}</p>
      {error && (
        <p role="alert" className="text-[13px] text-red-text-2">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending || !reason.trim()}
          className="rounded-button bg-red-fill px-3 py-2 font-medium text-white disabled:opacity-50"
        >
          {t("confirm")}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-button border border-line-strong px-3 py-2 font-medium hover:bg-surface-2"
        >
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}
