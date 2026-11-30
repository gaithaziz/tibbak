"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { EXPENSE_CATEGORIES } from "@/server/db/schema/billing";
import { addRecurringAction, recordRecurringAction, setRecurringActiveAction } from "./actions";

const field = "rounded-button border border-line-strong px-3 py-2.5 focus:border-brand";

/** Save a bill or salary that comes back every month. */
export function AddRecurringForm() {
  const t = useTranslations("Finance.recurring");
  const te = useTranslations("Finance.expenses");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<(typeof EXPENSE_CATEGORIES)[number]>("rent");
  const [amount, setAmount] = useState("");
  const [day, setDay] = useState("1");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-[15px] font-medium text-brand hover:underline"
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
          const res = await addRecurringAction({ category, amount, dayOfMonth: Number(day), note });
          if (res.ok) {
            setOpen(false);
            setAmount("");
            setNote("");
            router.refresh();
          } else setError(te(`errors.${res.error}`));
        });
      }}
    >
      <label className="flex flex-col gap-1.5">
        <span className="text-[14px] font-medium">{te("category")}</span>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as typeof category)}
          className={field}
        >
          {EXPENSE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {te(`categories.${c}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-[14px] font-medium">{t("what")}</span>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={120}
          required
          className={field}
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-[14px] font-medium">{te("amount")}</span>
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
        <span className="text-[14px] font-medium">{t("day")}</span>
        <input
          type="number"
          min={1}
          max={28}
          value={day}
          onChange={(e) => setDay(e.target.value)}
          dir="ltr"
          required
          className={`num text-start ${field}`}
        />
      </label>
      {error && (
        <p role="alert" className="text-[14px] text-red-text-2 sm:col-span-2">
          {error}
        </p>
      )}
      <div className="flex gap-3 sm:col-span-2">
        <button
          type="submit"
          disabled={pending || !amount.trim() || !note.trim()}
          className="rounded-button bg-brand px-5 py-2 font-medium text-white disabled:opacity-50"
        >
          {te("save")}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="px-3 py-2 text-muted hover:underline">
          {te("cancel")}
        </button>
      </div>
    </form>
  );
}

/** "Paid" records this month's entry; "stop" / "resume" turns the bill off or on. */
export function RecurringActions({
  id,
  month,
  active,
  recorded,
}: {
  id: string;
  month: string;
  active: boolean;
  recorded: boolean;
}) {
  const t = useTranslations("Finance.recurring");
  const te = useTranslations("Finance.expenses");
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const res = await fn();
      if (res.ok) {
        setError(null);
        router.refresh();
      } else setError(te(`errors.${res.error ?? "unknown"}` as "errors.unknown"));
    });
  return (
    <span className="flex flex-wrap items-center gap-3">
      {active && !recorded && (
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => recordRecurringAction({ id, month }))}
          className="rounded-button border border-line-strong px-3 py-1 text-[14px] font-medium hover:bg-surface-2 disabled:opacity-50"
        >
          {t("markPaid")}
        </button>
      )}
      <button
        type="button"
        disabled={pending}
        onClick={() => run(() => setRecurringActiveAction({ id, active: !active }))}
        className="text-[13px] text-muted hover:underline disabled:opacity-50"
      >
        {active ? t("stop") : t("resume")}
      </button>
      {error && (
        <span role="alert" className="text-[13px] text-red-text-2">
          {error}
        </span>
      )}
    </span>
  );
}
