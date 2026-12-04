import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { formatDate, formatNumber } from "@/lib/format";
import type { RemovedEntry } from "./removal";
import { RestoreEntryButton } from "./remove-controls";

/**
 * The owner's «المحذوفة (n)» at the foot of a record tab: what was removed, when, by whom and why, with a restore
 * button. Folded by default; nothing renders when there is nothing removed (or for anyone but the owner, who gets
 * an empty list from `listRemoved`).
 */
export async function RemovedEntries({
  entries,
  locale,
  labels = {},
}: {
  entries: RemovedEntry[];
  locale: Locale;
  /** Readable names for stored keys (a form's template key → its title). */
  labels?: Record<string, string>;
}) {
  if (entries.length === 0) return null;
  const t = await getTranslations("Records");
  return (
    <details className="group mt-8 rounded-card border border-line bg-surface">
      <summary className="cursor-pointer list-none px-4 py-3 text-[14px] text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
        {t("removedTitle")} <span className="num">({formatNumber(entries.length, locale)})</span>
      </summary>
      <ul className="divide-y divide-line-soft border-t border-line-soft">
        {entries.map((e) => (
          <li
            key={`${e.kind}:${e.id}`}
            className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-[14px]"
          >
            <span className="min-w-0 flex-1">
              <span className="block font-medium text-muted">
                {t(`kinds.${e.kind}`)} · {labels[e.label] ?? e.label}
              </span>
              <span className="num block text-[13px] text-muted">
                {[formatDate(e.removedAt, locale), e.removedBy].filter(Boolean).join(" · ")}
              </span>
              <span className="block text-[13px] text-ink-2">{t("reason", { reason: e.reason })}</span>
            </span>
            <RestoreEntryButton kind={e.kind} id={e.id} />
          </li>
        ))}
      </ul>
    </details>
  );
}
