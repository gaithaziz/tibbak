"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { formatDate } from "@/lib/format";
import { addChartEntryAction } from "./actions";
import { PERMANENT_LOWER, PERMANENT_UPPER, PRIMARY_LOWER, PRIMARY_UPPER, SURFACES } from "./fdi";
import { currentChart, headline, type ChartEntry } from "./state";
import { toothClass } from "./tooth-style";

const CONDITIONS = ["healthy", "decay", "filling", "crown", "root_canal", "missing", "implant"] as const;
const STATUSES = ["existing", "planned", "done"] as const;
const WHOLE_ONLY = ["missing", "implant", "crown", "root_canal"];
const ABBR: Record<string, string> = {
  decay: "C",
  filling: "F",
  crown: "Cr",
  root_canal: "RC",
  missing: "×",
  implant: "I",
};
const fmt = (n: number, locale: string) =>
  new Intl.NumberFormat(locale === "ar" ? "ar-JO" : "en", { useGrouping: false }).format(n);

/**
 * The FDI tooth chart: permanent teeth on top, primary below (shown when there is a primary finding or on request).
 * The patient's right is on the viewer's left, as on paper; the grid is left-to-right in both languages. Picking a
 * tooth opens its card with its findings, history and a form to add one.
 */
export function ToothChart({
  patientId,
  entries,
  canWrite,
}: {
  patientId: string;
  entries: (Omit<ChartEntry, "createdAt"> & { createdAt: string })[];
  canWrite: boolean;
}) {
  const t = useTranslations("Dental");
  const locale = useLocale();
  const router = useRouter();
  const log: ChartEntry[] = entries.map((e) => ({ ...e, createdAt: new Date(e.createdAt) }));
  const chart = currentChart(log);
  const hasPrimary = log.some((e) => e.tooth >= 51);
  const [showPrimary, setShowPrimary] = useState(hasPrimary);
  const [tooth, setTooth] = useState<number | null>(null);
  const [f, setF] = useState({ condition: "decay", surface: "", status: "existing" });
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const row = (teeth: readonly number[]) => (
    <div className="flex gap-1">
      {teeth.map((n) => {
        const h = headline(chart.get(n));
        return (
          <button
            key={n}
            type="button"
            aria-label={`${t("tooth")} ${fmt(n, locale)}${h ? `: ${t(`conditions.${h.condition}`)}` : ""}`}
            aria-pressed={tooth === n}
            onClick={() => {
              setTooth(n);
              setError(null);
            }}
            className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-control border px-0.5 py-1 text-[12px] ${toothClass(h)} ${tooth === n ? "ring-2 ring-brand ring-offset-1" : ""}`}
          >
            <span className="num">{fmt(n, locale)}</span>
            <span className="text-[13px] font-semibold leading-none">{h ? ABBR[h.condition] : "·"}</span>
          </button>
        );
      })}
    </div>
  );
  const view = tooth ? chart.get(tooth) : undefined;
  const history = tooth ? log.filter((e) => e.tooth === tooth).reverse() : [];
  const select = "rounded-button border border-line-strong bg-surface px-3 py-2";

  return (
    <div className="flex flex-col gap-5 2xl:grid 2xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex flex-col gap-3">
        <div dir="ltr" className="overflow-x-auto rounded-card border border-line bg-surface">
          <div dir="ltr" className="flex min-w-[36rem] flex-col gap-2 p-3">
            {row(PERMANENT_UPPER)}
            <div className="h-px bg-line" />
            {row(PERMANENT_LOWER)}
            {showPrimary && (
              <>
                <div className="my-1 h-px bg-line-strong" />
                <div className="mx-auto flex w-3/4 flex-col gap-2">
                  {row(PRIMARY_UPPER)}
                  {row(PRIMARY_LOWER)}
                </div>
              </>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted">
          {Object.entries(ABBR).map(([k, a]) => (
            <span key={k}>
              <b className="text-ink">{a}</b> {t(`conditions.${k}`)}
            </span>
          ))}
          {!hasPrimary && (
            <button
              type="button"
              className="text-brand hover:underline"
              onClick={() => setShowPrimary((v) => !v)}
            >
              {showPrimary ? t("hidePrimary") : t("showPrimary")}
            </button>
          )}
        </div>
        <p className="text-[13px] text-muted">{t("legend")}</p>
      </div>

      <aside className="rounded-card border border-line bg-surface p-4" aria-live="polite">
        {tooth === null ? (
          <p className="text-muted">{t("pick")}</p>
        ) : (
          <div className="flex flex-col gap-4">
            <h3 className="text-[16px] font-semibold">
              {t("tooth")} <span className="num">{fmt(tooth, locale)}</span>
            </h3>
            {view ? (
              <ul className="flex flex-col gap-1 text-[15px]">
                {view.whole && (
                  <li>
                    {t(`conditions.${view.whole.condition}`)} ·{" "}
                    <span className="text-muted">{t(`statuses.${view.whole.status}`)}</span>
                  </li>
                )}
                {view.surfaces.map((s) => (
                  <li key={s.surface}>
                    {t(`conditions.${s.condition}`)} ({t(`surfaces.${s.surface}`)}) ·{" "}
                    <span className="text-muted">{t(`statuses.${s.status}`)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-muted">{t("noFindings")}</p>
            )}
            {canWrite && (
              <form
                className="flex flex-col gap-2 border-t border-line-soft pt-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  setError(null);
                  start(async () => {
                    const res = await addChartEntryAction({
                      patientId,
                      tooth,
                      surface: f.surface || null,
                      condition: f.condition,
                      status: f.status,
                    });
                    if (res.ok) router.refresh();
                    else setError(t("errors.invalid"));
                  });
                }}
              >
                <select
                  aria-label={t("condition")}
                  value={f.condition}
                  onChange={(e) =>
                    setF({
                      ...f,
                      condition: e.target.value,
                      surface: WHOLE_ONLY.includes(e.target.value) ? "" : f.surface,
                    })
                  }
                  className={select}
                >
                  {CONDITIONS.map((c) => (
                    <option key={c} value={c}>
                      {t(`conditions.${c}`)}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={t("surface")}
                  value={f.surface}
                  disabled={WHOLE_ONLY.includes(f.condition)}
                  onChange={(e) => setF({ ...f, surface: e.target.value })}
                  className={select}
                >
                  <option value="">{t("wholeTooth")}</option>
                  {SURFACES.map((s) => (
                    <option key={s} value={s}>
                      {t(`surfaces.${s}`)}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={t("status")}
                  value={f.status}
                  onChange={(e) => setF({ ...f, status: e.target.value })}
                  className={select}
                >
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {t(`statuses.${s}`)}
                    </option>
                  ))}
                </select>
                {error && (
                  <p role="alert" className="text-[14px] text-red-text-2">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={pending}
                  className="rounded-button bg-brand px-4 py-2 font-medium text-white hover:bg-brand-hover disabled:opacity-50"
                >
                  {t("add")}
                </button>
              </form>
            )}
            {history.length > 0 && (
              <div className="border-t border-line-soft pt-3">
                <h4 className="text-[13px] font-semibold text-muted">{t("history")}</h4>
                <ul className="mt-1 flex flex-col gap-0.5 text-[14px]">
                  {history.map((e) => (
                    <li key={e.id} className="text-muted">
                      <span className="num">{formatDate(e.createdAt, locale as Locale)}</span>{" "}
                      {t(`conditions.${e.condition}`)}
                      {e.surface ? ` (${t(`surfaces.${e.surface}`)})` : ""} · {t(`statuses.${e.status}`)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
