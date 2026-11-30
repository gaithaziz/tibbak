"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { formatMoney, parseMoneyToFils, toAsciiDigits } from "@/lib/format";
import { collectPaymentAction, getCollectionAction } from "./actions";
import { changeDue, discountFor } from "./money";
import type { getCollection } from "./service";

type Data = NonNullable<Awaited<ReturnType<typeof getCollection>>>;
const METHODS = ["cash", "card", "cliq", "insurance"] as const;
const field = "rounded-button border border-line-strong px-3 py-2.5 text-start focus:border-brand";
const filsToInput = (fils: number) => (fils / 1000).toString();

/** Collect payment (docs/DESIGN.md › PaymentDialog): lines → discount → total → method → received/change → partial. */
export function CollectDialog({
  patientId,
  triggerClassName,
  label,
}: {
  patientId: string;
  triggerClassName: string;
  label?: string;
}) {
  const t = useTranslations("Billing");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [includePrevious, setIncludePrevious] = useState(false);
  const [pct, setPct] = useState("");
  const [reason, setReason] = useState("");
  const [method, setMethod] = useState<(typeof METHODS)[number]>("cash");
  const [amount, setAmount] = useState<string | null>(null); // null = follow the due amount
  const [received, setReceived] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState<{ paid: number; remaining: number } | null>(null);

  function open() {
    setData(null);
    setLoadError(null);
    setError(null);
    setDone(null);
    setIncludePrevious(false);
    setPct("");
    setReason("");
    setAmount(null);
    setReceived("");
    dialog.current?.showModal();
    getCollectionAction(patientId).then((res) => {
      if (res.ok && "data" in res) setData(res.data);
      else setLoadError(t(`errors.${res.ok ? "unknown" : res.error}`));
    });
  }

  const m = (n: number) => formatMoney(n, locale);
  const pctNum = /^\d{1,3}$/.test(pct) ? Math.min(100, Number(pct)) : 0;
  const hasPrevious = data ? data.previousOutstandingFils > 0 : false;
  const basis = data ? (includePrevious ? data.totalOutstandingFils : data.visitShareFils) : 0;
  const discount = discountFor(basis, pctNum);
  const due = basis - discount;
  const amountFils = amount === null ? due : parseMoneyToFils(amount);
  const owedAfterDiscount = data ? data.totalOutstandingFils - discount : 0;
  const valid =
    amountFils !== null &&
    amountFils > 0 &&
    amountFils <= owedAfterDiscount &&
    (pctNum === 0 || reason.trim() !== "");
  const receivedFils = parseMoneyToFils(received);
  const remaining = amountFils !== null ? Math.max(0, owedAfterDiscount - amountFils) : owedAfterDiscount;

  function submit() {
    if (!data || !valid || amountFils === null) return;
    setError(null);
    startTransition(async () => {
      const res = await collectPaymentAction({
        patientId,
        includePrevious,
        discountPct: pctNum,
        discountReason: reason,
        method,
        amount: filsToInput(amountFils),
      });
      if (res.ok && "receiptPaymentId" in res) {
        setDone({ paid: res.paidFils, remaining: res.remainingFils });
        dialog.current?.close();
        // The receipt page is the confirmation: print it, send it on WhatsApp, or tap "done".
        router.push(`/receipts/${res.receiptPaymentId}`);
      } else if (res.ok) {
        router.refresh();
      } else setError(t(`errors.${res.error}`));
    });
  }

  return (
    <>
      <button type="button" onClick={open} className={triggerClassName}>
        {label ?? t("collect")}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="collect-title"
        className="m-auto w-full max-w-md max-sm:mb-0 max-sm:max-w-none max-sm:rounded-b-none rounded-dialog border border-line bg-surface p-0 shadow-[0_24px_60px_rgba(0,0,0,.18)] backdrop:bg-black/30"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="flex max-h-[90vh] flex-col"
        >
          <div className="flex items-center justify-between border-b border-line px-6 py-4">
            <div>
              <h2 id="collect-title" className="text-[18px] font-semibold">
                {t("title")}
              </h2>
              {data && (
                <p className="text-[14px] text-muted">
                  {locale === "en" && data.patient.nameEn ? data.patient.nameEn : data.patient.nameAr}
                  {data.current && (
                    <>
                      {" · "}
                      {t("invoiceNo")} <span className="num">{data.current.number}</span>
                    </>
                  )}
                </p>
              )}
            </div>
            <button
              type="button"
              aria-label={t("close")}
              onClick={() => dialog.current?.close()}
              className="rounded-control px-2 py-1 text-muted hover:bg-surface-2"
            >
              ×
            </button>
          </div>

          <div className="flex flex-col gap-4 overflow-y-auto px-6 py-5">
            {loadError && (
              <p role="alert" className="rounded-control bg-red-bg px-3 py-2 text-[14px] text-red-text">
                {loadError}
              </p>
            )}
            {!data && !loadError && <p className="text-muted">{t("loading")}</p>}
            {data && !data.current && <p className="text-muted">{t("nothingOwed")}</p>}

            {data?.current && done && (
              <div role="status" className="rounded-card border border-line p-4 text-center">
                <p className="text-[18px] font-semibold">{t("done")}</p>
                <p className="num mt-1 text-[24px] font-semibold">{m(done.paid)}</p>
                {done.remaining > 0 && (
                  <p className="mt-1 text-[14px] text-amber-text">
                    {t("debtLeft", { amount: m(done.remaining) })}
                  </p>
                )}
              </div>
            )}

            {data?.current && !done && (
              <>
                <ul className="divide-y divide-line-soft rounded-card border border-line text-[15px]">
                  {data.current.items.slice(-1).map((it, i) => (
                    <li key={i} className="flex justify-between px-3 py-2">
                      <span>{it.description}</span>
                      <span className="num">{m(it.qty * it.unitPriceFils)}</span>
                    </li>
                  ))}
                  {hasPrevious && (
                    <li className="flex items-center justify-between gap-3 px-3 py-2">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={includePrevious}
                          onChange={(e) => {
                            setIncludePrevious(e.target.checked);
                            setAmount(null);
                          }}
                          className="size-4"
                        />
                        <span>{t("previousBalance")}</span>
                      </label>
                      <span className="num text-amber-text">{m(data.previousOutstandingFils)}</span>
                    </li>
                  )}
                  {discount > 0 && (
                    <li className="flex justify-between px-3 py-2 text-good-text">
                      <span>{t("discount")}</span>
                      <span className="num">−{m(discount)}</span>
                    </li>
                  )}
                </ul>

                {data.maxDiscountPct > 0 && (
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="flex w-28 flex-col gap-1">
                      <span className="text-[13px] text-muted">
                        {t("discountPct", { max: data.maxDiscountPct })}
                      </span>
                      <input
                        value={pct}
                        onChange={(e) => {
                          setPct(toAsciiDigits(e.target.value).replace(/\D/g, "").slice(0, 3));
                          setAmount(null);
                        }}
                        inputMode="numeric"
                        dir="ltr"
                        placeholder="0"
                        className={`${field} num`}
                      />
                    </label>
                    {pctNum > 0 && (
                      <label className="flex min-w-40 flex-1 flex-col gap-1">
                        <span className="text-[13px] text-muted">{t("discountReason")}</span>
                        <input
                          value={reason}
                          onChange={(e) => setReason(e.target.value)}
                          maxLength={200}
                          className={field}
                        />
                      </label>
                    )}
                    {pctNum > data.maxDiscountPct && (
                      <p role="alert" className="w-full text-[13px] text-red-text-2">
                        {t("errors.discount_over_limit")}
                      </p>
                    )}
                  </div>
                )}

                <div className="text-center">
                  <p className="text-[14px] text-muted">{t("total")}</p>
                  <p className="num text-[34px] font-bold leading-tight">{m(due)}</p>
                </div>

                <div
                  role="group"
                  aria-label={t("method")}
                  className="grid grid-cols-4 gap-1 rounded-control bg-surface-2 p-0.5 text-[14px]"
                >
                  {METHODS.map((k) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={method === k}
                      onClick={() => setMethod(k)}
                      className={`rounded-chip px-2 py-2 ${method === k ? "bg-surface font-medium ring-1 ring-line-strong" : "text-muted"}`}
                    >
                      {t(`methods.${k}`)}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="text-[13px] text-muted">{t("payNow")}</span>
                    <input
                      value={amount ?? filsToInput(due)}
                      onChange={(e) => setAmount(e.target.value)}
                      inputMode="decimal"
                      dir="ltr"
                      className={`${field} num`}
                    />
                  </label>
                  {method === "cash" && (
                    <label className="flex flex-col gap-1">
                      <span className="text-[13px] text-muted">{t("received")}</span>
                      <input
                        value={received}
                        onChange={(e) => setReceived(e.target.value)}
                        inputMode="decimal"
                        dir="ltr"
                        className={`${field} num`}
                      />
                    </label>
                  )}
                </div>
                {method === "cash" && receivedFils !== null && amountFils !== null && (
                  <p className="num text-[15px]">
                    {t("change")}:{" "}
                    <span className="font-semibold">{m(changeDue(receivedFils, amountFils))}</span>
                  </p>
                )}
                {valid && remaining > 0 && (
                  <p className="text-[14px] text-amber-text">{t("partial", { amount: m(remaining) })}</p>
                )}
                {amountFils !== null && amountFils > owedAfterDiscount && (
                  <p role="alert" className="text-[13px] text-red-text-2">
                    {t("errors.invalid_amount")}
                  </p>
                )}
              </>
            )}

            {error && (
              <p role="alert" className="rounded-control bg-red-bg px-3 py-2 text-[14px] text-red-text">
                {error}
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-line bg-surface-3 px-6 py-3.5">
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className="rounded-button border border-line-strong px-4 py-2 font-medium hover:bg-surface-2"
            >
              {done ? t("close") : t("cancel")}
            </button>
            {!done && (
              <button
                type="submit"
                disabled={!valid || pending || pctNum > (data?.maxDiscountPct ?? 0)}
                className="rounded-button bg-ink px-5 py-2 font-medium text-white disabled:opacity-50"
              >
                {pending ? t("collecting") : t("collect")}
              </button>
            )}
          </div>
        </form>
      </dialog>
    </>
  );
}
