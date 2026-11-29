import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { formatDate, formatTime } from "@/lib/format";
import { FormEditor, NewFormPicker } from "./form-editor";
import { FormView } from "./form-view";
import type { EntryRow } from "./service";
import type { FormTemplate } from "./template";
import { getTemplate } from "./templates";

/** The record's Forms tab: start a form from the clinic's pack, fill drafts, read signed forms, correct them. */
export async function FormsTab({
  patientId,
  forms,
  memberId,
  canWrite,
  locale,
}: {
  patientId: string;
  forms: { entries: EntryRow[]; templates: FormTemplate[] };
  memberId: string;
  canWrite: boolean;
  locale: Locale;
}) {
  const t = await getTranslations("Forms");
  const byDay = new Map<string, EntryRow[]>();
  for (const e of forms.entries) byDay.set(e.visitDate, [...(byDay.get(e.visitDate) ?? []), e]);
  return (
    <section className="mt-5 flex flex-col gap-6">
      {canWrite && (
        <NewFormPicker
          patientId={patientId}
          templates={forms.templates.map((x) => ({ key: x.key, titleAr: x.titleAr, titleEn: x.titleEn }))}
        />
      )}
      {forms.entries.length === 0 && <p className="text-muted">{t("empty")}</p>}
      {[...byDay.entries()].map(([day, entries]) => (
        <div key={day}>
          <h3 className="num text-[14px] font-semibold text-muted">
            {formatDate(new Date(`${day}T12:00:00Z`), locale)}
          </h3>
          <ul className="mt-2 flex flex-col gap-3">
            {entries.map((e) => {
              const template = getTemplate(e.templateKey);
              if (!template) return null;
              const draft = !e.signedAt;
              return (
                <li key={e.id} className="rounded-card border border-line bg-surface p-4">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <h4 className="text-[16px] font-semibold">
                      {locale === "en" ? template.titleEn : template.titleAr}
                    </h4>
                    <span className="text-[13px] text-muted">{e.authorName}</span>
                    {e.amendsEntryId && (
                      <span className="rounded-chip bg-amber-bg px-2 text-[13px] text-amber-text">
                        {t("amendment")}
                      </span>
                    )}
                    {draft ? (
                      <span className="rounded-chip bg-surface-2 px-2 text-[13px] text-muted">
                        {t("draft")}
                      </span>
                    ) : (
                      <span className="num text-[13px] text-muted">
                        {t("signedAt", { time: formatTime(e.signedAt!, locale) })}
                      </span>
                    )}
                  </div>
                  {draft && canWrite && e.authorId === memberId ? (
                    <FormEditor entryId={e.id} template={template} initial={e.values} />
                  ) : (
                    <>
                      <div className="mt-3">
                        <FormView template={template} values={e.values} locale={locale} />
                      </div>
                      {!draft && canWrite && (
                        <div className="mt-3">
                          <FormEditor entryId={e.id} template={template} initial={e.values} amend />
                        </div>
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
