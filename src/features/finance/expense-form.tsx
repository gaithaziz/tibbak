"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { EXPENSE_CATEGORIES } from "@/server/db/schema/billing";
import { addExpenseAction, voidExpenseAction } from "./actions";

const field = "rounded-button border border-line-strong px-3 py-2.5 focus:border-brand";

/** Record money spent: category, amount, day, optional note. */
export function ExpenseForm({ today }: { today: string }) {
  const t = useTranslations("Finance.expenses");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<(typeof EXPENSE_CATEGORIES)[number]>("rent");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-button bg-brand px-4 py-2 font-medium text-white hover:bg-brand-hover"
      >
        {t("add")}
      </button>
    );
  return (
    <form
      className="grid gap-3 rounded-card border border-line bg-surface p-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const res = await addExpenseAction({ category, amount, date, note: note.trim() || null });
          if (res.ok) {
            setOpen(false);
            setAmount("");
            setNote("");
            router.refresh();
          } else setError(t(`errors.${res.error}`));
        });
      }}
    >
      <label className="flex flex-col gap-1.5">
        <span className="text-[14px] font-medium">{t("category")}</span>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as typeof category)}
          className={field}
        >
          {EXPENSE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {t(`categories.${c}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-[14px] font-medium">{t("amount")}</span>
        <input
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          inputMode="decimal"
          dir="ltr"
          required
          className={`num text-start ${field}`}
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-[14px] font-medium">{t("date")}</span>
        <input
          type="date"
          value={date}
          max={today}
          onChange={(e) => setDate(e.target.value)}
          required
          dir="ltr"
          className={`num text-start ${field}`}
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-[14px] font-medium">{t("note")}</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className={field} />
      </label>
      {error && (
        <p role="alert" className="text-[14px] text-red-text-2 sm:col-span-2">
          {error}
        </p>
      )}
      <div className="flex gap-3 sm:col-span-2">
        <button
          type="submit"
          disabled={pending || amount.trim() === ""}
          className="rounded-button bg-brand px-5 py-2 font-medium text-white disabled:opacity-50"
        >
          {t("save")}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="px-3 py-2 text-muted hover:underline">
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}

/** Void one expense with a reason (it stays in the book, out of the totals). */
export function VoidExpenseButton({ id }: { id: string }) {
  const t = useTranslations("Finance.expenses");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-[13px] text-red-text-2 hover:underline"
      >
        {t("void")}
      </button>
    );
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await voidExpenseAction({ id, reason });
          if (res.ok) router.refresh();
          else setError(t(`errors.${res.error}`));
        });
      }}
    >
      <input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={200}
        aria-label={t("voidReason")}
        placeholder={t("voidReason")}
        className="rounded-button border border-line-strong px-2 py-1 text-[14px]"
      />
      <button
        type="submit"
        disabled={pending || !reason.trim()}
        className="text-[13px] text-red-text-2 disabled:opacity-50"
      >
        {t("voidConfirm")}
      </button>
      {error && (
        <span role="alert" className="text-[13px] text-red-text-2">
          {error}
        </span>
      )}
    </form>
  );
}
