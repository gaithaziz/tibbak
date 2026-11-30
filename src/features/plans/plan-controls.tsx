"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { PERMANENT_LOWER, PERMANENT_UPPER, PRIMARY_LOWER, PRIMARY_UPPER } from "@/features/dental/fdi";
import { OPEN_EVENT, type OpenDetail } from "@/features/appointments/new-appointment";
import type { PatientHit } from "@/features/appointments/service";
import { useRouter } from "@/i18n/navigation";
import { addItemAction, createPlanAction, setItemStatusAction } from "./actions";

const input = "w-full rounded-button border border-line-strong bg-surface px-3 py-2 focus:border-brand";
const primary =
  "rounded-button bg-brand px-4 py-2 font-medium text-white hover:bg-brand-hover disabled:opacity-50";

function useRun() {
  const t = useTranslations("Plans.errors");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function run(fn: () => Promise<{ ok: boolean; error?: string }>, onOk?: () => void) {
    setError(null);
    start(async () => {
      const res = await fn();
      if (res.ok) {
        onOk?.();
        router.refresh();
      } else setError(t.has(res.error ?? "") ? t(res.error!) : t("unknown"));
    });
  }
  return { run, pending, error };
}

export function NewPlan({ patientId }: { patientId: string }) {
  const t = useTranslations("Plans");
  const { run, pending, error } = useRun();
  const [title, setTitle] = useState("");
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () => createPlanAction({ patientId, title }),
          () => setTitle(""),
        );
      }}
    >
      <label className="flex min-w-48 flex-1 flex-col gap-1">
        <span className="text-[14px] font-medium">{t("planTitle")}</span>
        <input
          required
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className={input}
        />
      </label>
      <button type="submit" disabled={pending} className={primary}>
        {t("newPlan")}
      </button>
      {error && (
        <span role="alert" className="text-[14px] text-red-text-2">
          {error}
        </span>
      )}
    </form>
  );
}

export function AddItem({ planId, dental }: { planId: string; dental: boolean }) {
  const t = useTranslations("Plans");
  const { run, pending, error } = useRun();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ phase: "1", description: "", tooth: "", price: "" });
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-[14px] text-brand hover:underline">
        {t("addItem")}
      </button>
    );
  const teeth = [...PERMANENT_UPPER, ...PERMANENT_LOWER, ...PRIMARY_UPPER, ...PRIMARY_LOWER];
  return (
    <form
      className="grid gap-3 rounded-card border border-line p-3 sm:grid-cols-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () =>
            addItemAction({
              planId,
              phase: Number(f.phase),
              description: f.description,
              tooth: f.tooth ? Number(f.tooth) : null,
              price: f.price,
            }),
          () => setF({ ...f, description: "", tooth: "", price: "" }),
        );
      }}
    >
      <label className="flex flex-col gap-1 sm:col-span-2">
        <span className="text-[14px] font-medium">{t("description")}</span>
        <input
          required
          maxLength={200}
          value={f.description}
          onChange={(e) => setF({ ...f, description: e.target.value })}
          className={input}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-[14px] font-medium">{t("phase")}</span>
        <input
          type="number"
          min={1}
          max={20}
          dir="ltr"
          value={f.phase}
          onChange={(e) => setF({ ...f, phase: e.target.value })}
          className={input}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-[14px] font-medium">{t("price")}</span>
        <input
          required
          inputMode="decimal"
          dir="ltr"
          value={f.price}
          onChange={(e) => setF({ ...f, price: e.target.value })}
          className={input}
        />
      </label>
      {dental && (
        <label className="flex flex-col gap-1">
          <span className="text-[14px] font-medium">{t("tooth")}</span>
          <select value={f.tooth} onChange={(e) => setF({ ...f, tooth: e.target.value })} className={input}>
            <option value="" />
            {teeth.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      )}
      {error && (
        <p role="alert" className="text-[14px] text-red-text-2 sm:col-span-4">
          {error}
        </p>
      )}
      <div className="flex gap-2 sm:col-span-4">
        <button type="submit" disabled={pending} className={primary}>
          {t("add")}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-button border border-line-strong px-4 py-2 font-medium hover:bg-surface-2"
        >
          {t("close")}
        </button>
      </div>
    </form>
  );
}

export function ItemActions({
  itemId,
  status,
  patient,
}: {
  itemId: string;
  status: string;
  /** Lets «حجز موعد» open the booking dialog with this patient chosen. */
  patient?: PatientHit;
}) {
  const t = useTranslations("Plans");
  const { run, pending, error } = useRun();
  const go = (next: "planned" | "done" | "cancelled") =>
    run(() => setItemStatusAction({ itemId, status: next }));
  const link = "text-[14px] text-brand hover:underline disabled:opacity-50";
  return (
    <span className="flex flex-wrap items-center gap-x-4 print:hidden">
      {status === "planned" && patient && (
        <button
          type="button"
          className={link}
          onClick={() =>
            window.dispatchEvent(
              new CustomEvent<OpenDetail>(OPEN_EVENT, { detail: { patient, planItemId: itemId } }),
            )
          }
        >
          {t("bookVisit")}
        </button>
      )}
      {(status === "planned" || status === "booked") && (
        <>
          <button type="button" disabled={pending} className={link} onClick={() => go("done")}>
            {t("markDone")}
          </button>
          <button
            type="button"
            disabled={pending}
            className={`${link} !text-red-text-2`}
            onClick={() => go("cancelled")}
          >
            {t("cancelItem")}
          </button>
        </>
      )}
      {status === "cancelled" && (
        <button type="button" disabled={pending} className={link} onClick={() => go("planned")}>
          {t("restore")}
        </button>
      )}
      {error && (
        <span role="alert" className="text-[13px] text-red-text-2">
          {error}
        </span>
      )}
    </span>
  );
}
