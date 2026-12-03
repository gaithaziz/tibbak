import { getTranslations } from "next-intl/server";
import { ConditionTag } from "./dental-record";
import { conditionName, entryColour, groupByTooth, type ChartEntry } from "./state";

/** The patient panel's specialty block for dental clinics: the last few teeth worked on and the next planned treatment. */
export async function DentalSummary({
  entries,
  next,
}: {
  entries: ChartEntry[];
  next: { description: string; tooth: string | null } | null;
}) {
  const t = await getTranslations("Dental");
  const groups = groupByTooth(entries).slice(0, 4);
  return (
    <section aria-label={t("summary")} className="flex flex-col gap-2 border-b border-line px-6 py-4">
      <h3 className="text-[14px] font-semibold text-muted">{t("summary")}</h3>
      {groups.length === 0 ? (
        <p className="text-[14px] text-muted">{t("empty")}</p>
      ) : (
        <ul className="flex flex-col gap-1 text-[14px]">
          {groups.map((g) => (
            <li key={g.key} className="flex flex-wrap items-baseline gap-x-2">
              <span className="num font-medium">{g.tooth}</span>
              <ConditionTag
                colour={entryColour(g.entries[0])}
                name={conditionName(g.entries[0], (k) => t(`conditions.${k}`))}
              />
              <span className="text-muted">· {t(`statuses.${g.entries[0].status}`)}</span>
            </li>
          ))}
        </ul>
      )}
      {next && (
        <p className="text-[14px]">
          <span className="text-muted">{t("nextPlanned")}: </span>
          {next.description}
          {next.tooth && <span className="num"> · {next.tooth}</span>}
        </p>
      )}
    </section>
  );
}
