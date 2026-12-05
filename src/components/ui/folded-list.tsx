"use client";

import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@/i18n/routing";
import { formatNumber } from "@/lib/format";
import { useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/icons";

export type FoldItem = {
  id: string;
  /** Groups items for the filter chips (a form's template, a test's type…). */
  type: string;
  /** The one-line summary: what it is. */
  title: ReactNode;
  /** Quiet context after the title: date, who. */
  meta?: ReactNode;
  /** Small status chips (draft, amendment, overdue…). */
  badges?: ReactNode;
  /** The full entry, shown when open. */
  body: ReactNode;
  /** Open at first (the newest entry, a draft being written). */
  open?: boolean;
};

/**
 * Every long list on a patient's record (docs/DESIGN.md › Folded lists): one line per entry, the newest open, any line
 * opens on click or Enter (native <details>, so it works with the keyboard and screen readers). With two or more
 * types, chips filter by type and show counts. The same component on every tab and for every specialty.
 */
export function FoldedList({
  items,
  types,
  empty,
}: {
  items: FoldItem[];
  /** Label of each type, in the order the chips show. */
  types?: { key: string; label: string }[];
  empty?: ReactNode;
}) {
  const t = useTranslations("FoldedList");
  const locale = useLocale() as Locale;
  const [filter, setFilter] = useState<string>("all");
  const counts = new Map<string, number>();
  for (const i of items) counts.set(i.type, (counts.get(i.type) ?? 0) + 1);
  const chips = (types ?? []).filter((x) => counts.get(x.key));
  const showChips = chips.length >= 2;
  const chip = (key: string, label: ReactNode, n: number) => (
    <button
      key={key}
      type="button"
      aria-pressed={filter === key}
      onClick={() => setFilter(key)}
      className={`rounded-chip px-3 py-1 text-[14px] ${filter === key ? "bg-solid text-white" : "bg-surface-2 text-muted hover:text-ink"}`}
    >
      {label} <span className="num">{formatNumber(n, locale)}</span>
    </button>
  );

  return (
    <div className="flex flex-col gap-3">
      {showChips && (
        <div role="group" aria-label={t("filter")} className="flex flex-wrap gap-2">
          {chip("all", t("all"), items.length)}
          {chips.map((x) => chip(x.key, x.label, counts.get(x.key) ?? 0))}
        </div>
      )}

      {items.length === 0 ? (
        empty
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((i) =>
            filter !== "all" && i.type !== filter ? null : (
              <li key={i.id}>
                <details open={i.open} className="group rounded-card border border-line bg-surface">
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 rounded-card px-4 py-3 hover:bg-surface-3 [&::-webkit-details-marker]:hidden">
                    <Icon
                      name="chevronDown"
                      size={16}
                      className="text-muted transition-transform -rotate-90 rtl:rotate-90 group-open:rotate-0 group-open:rtl:rotate-0 motion-reduce:transition-none"
                    />
                    <span className="text-[15px] font-semibold">{i.title}</span>
                    {i.badges}
                    {i.meta && <span className="num ms-auto text-[13px] text-muted">{i.meta}</span>}
                  </summary>
                  <div className="border-t border-line-soft px-4 pt-3 pb-4">{i.body}</div>
                </details>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}
