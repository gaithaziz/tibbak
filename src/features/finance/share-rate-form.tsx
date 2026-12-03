"use client";

import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@/i18n/routing";
import { formatMonth } from "@/lib/format";
import { addMonths } from "@/lib/tz";
import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { setShareAction } from "./actions";

const input = "h-10 w-full rounded-button border border-line-strong bg-surface px-3 text-[15px]";

/** Set a practitioner's share from a month on (a new rate never changes past months). */
export function ShareRateForm({
  month,
  options,
}: {
  month: string;
  options: { people: { id: string; name: string }[]; services: { id: string; name: string }[] };
}) {
  const t = useTranslations("Finance.shares");
  const locale = useLocale() as Locale;
  const router = useRouter();
  // Months as numbers (DESIGN › Formatting: never month names): a year back to three months ahead.
  const months = Array.from({ length: 16 }, (_, i) => addMonths(`${month}-01`, i - 12).slice(0, 7));
  const [pending, start] = useTransition();
  const [f, setF] = useState({ memberId: options.people[0]?.id ?? "", serviceId: "", pct: "", from: month });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (options.people.length === 0) return <p className="text-[14px] text-muted">{t("noPractitioners")}</p>;
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        setMsg(null);
        const sharePct = Number(
          f.pct.replace("٫", ".").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))),
        );
        start(async () => {
          const res = await setShareAction({
            memberId: f.memberId,
            serviceId: f.serviceId || null,
            sharePct,
            fromMonth: f.from,
          });
          if (res.ok) {
            setMsg({ ok: true, text: t("saved") });
            setF({ ...f, pct: "" });
            router.refresh();
          } else setMsg({ ok: false, text: t("error") });
        });
      }}
    >
      <label className="flex flex-col gap-1.5">
        <span className="text-[14px] font-medium text-ink-2">{t("practitioner")}</span>
        <select
          value={f.memberId}
          onChange={(e) => setF({ ...f, memberId: e.target.value })}
          className={input}
        >
          {options.people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-[14px] font-medium text-ink-2">{t("service")}</span>
        <select
          value={f.serviceId}
          onChange={(e) => setF({ ...f, serviceId: e.target.value })}
          className={input}
        >
          <option value="">{t("allServices")}</option>
          {options.services.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-[14px] font-medium text-ink-2">{t("rate")}</span>
          <input
            required
            inputMode="decimal"
            dir="ltr"
            value={f.pct}
            onChange={(e) => setF({ ...f, pct: e.target.value })}
            placeholder="40"
            className={input}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-[14px] font-medium text-ink-2">{t("from")}</span>
          <select value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} className={input}>
            {months.map((k) => (
              <option key={k} value={k}>
                {formatMonth(new Date(`${k}-15T12:00:00Z`), locale)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {msg && (
        <p
          role={msg.ok ? "status" : "alert"}
          className={`text-[14px] ${msg.ok ? "text-good-text" : "text-red-text-2"}`}
        >
          {msg.text}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="h-10 rounded-button bg-brand px-4 text-[15px] font-medium text-white hover:bg-brand-hover disabled:opacity-60"
      >
        {t("save")}
      </button>
    </form>
  );
}
