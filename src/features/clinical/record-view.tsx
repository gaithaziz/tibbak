import { Page } from "@/components/ui/page";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { formatAge, formatDate, formatMoney, formatNumber, formatPhone, formatTime } from "@/lib/format";
import { localToUtc } from "@/lib/tz";
import { BodyChart } from "@/features/body/body-chart";
import { PhotosTab } from "@/features/body/photos-tab";
import type { PhotoRow } from "@/features/body/photos";
import type { FindingEntry } from "@/features/body/state";
import { PrescriptionsTab } from "@/features/prescriptions/rx-tab";
import type { PrescriptionView } from "@/features/prescriptions/service";
import { ExercisesTab } from "@/features/exercises/exercises-tab";
import type { AssignmentView } from "@/features/exercises/service";
import { LabOrders, type LabOrderDto } from "@/features/dental/lab-orders";
import { DentalRecord } from "@/features/dental/dental-record";
import type { ConditionDto } from "@/features/dental/condition-list";
import type { ChartEntry } from "@/features/dental/state";
import { getPack } from "@/features/packs";
import { PlansTab } from "@/features/plans/plans-tab";
import type { PlanView } from "@/features/plans/service";
import { ProgressTab } from "@/features/measurements/progress-tab";
import type { Point } from "@/features/measurements/service";
import { FormsTab } from "@/features/forms/forms-tab";
import type { EntryRow } from "@/features/forms/service";
import type { FormTemplate } from "@/features/forms/template";
import { OpenFileButton } from "./open-file-button";
import { NoteActions, NoteComposer, OrderForm, ReviewButton } from "./record-controls";
import { isOverdue } from "./rules";
import type { getRecord } from "./service";
import { UploadButton } from "./upload-button";
import { MoveFileSelect } from "@/features/files/move-file";
import { folderOf, type Folder } from "@/features/files/folders";

type Record = NonNullable<Awaited<ReturnType<typeof getRecord>>>;
const secondary =
  "rounded-button border border-line-strong px-3 py-1.5 text-[14px] font-medium hover:bg-surface-2";

export async function RecordView({
  record,
  tab,
  locale,
  memberId,
  canWrite,
  folders,
  summary,
  canUpload,
  canSeeResults,
  forms,
  findings,
  photos,
  prescriptions,
  exercises,
  clinicName,
  chart,
  dentalExtra,
  plans,
  canChart,
  pack,
  progress,
  now,
}: {
  record: Record;
  tab:
    | "notes"
    | "tests"
    | "files"
    | "forms"
    | "progress"
    | "plan"
    | "dental"
    | "exercises"
    | "prescriptions"
    | "body"
    | "photos";
  locale: Locale;
  memberId: string;
  canWrite: boolean;
  summary: {
    next: { at: Date; service: string } | null;
    last: { at: Date; service: string } | null;
    balanceFils: number | null;
  };
  canUpload: boolean;
  canSeeResults: boolean;
  forms: { entries: EntryRow[]; templates: FormTemplate[] } | null;
  findings: (Omit<FindingEntry, "createdAt"> & { createdAt: string })[] | null;
  photos: PhotoRow[] | null;
  /** The clinic's file folders, in order (Files tab). */
  folders: Folder[] | null;
  prescriptions: PrescriptionView[] | null;
  exercises: { assignments: AssignmentView[]; library: { id: string; name: string }[] } | null;
  clinicName: string;
  chart: (Omit<ChartEntry, "createdAt"> & { createdAt: string })[] | null;
  /** X-rays per tooth and lab orders for the Teeth tab. */
  dentalExtra: {
    files: { id: string; tooth: string; name: string | null; createdAt: string }[];
    conditions: ConditionDto[];
    labs: LabOrderDto[];
    today: string;
  } | null;
  plans: PlanView[] | null;
  canChart: boolean;
  pack: string;
  progress: { series: { [key: string]: Point[] }; pack: string } | null;
  now: Date;
}) {
  const t = await getTranslations("Clinical");
  const folderName = (f: Pick<Folder, "preset" | "name">) =>
    f.name ?? t(`files.groups.${f.preset ?? "other"}`);
  const tp = await getTranslations("Patients");
  const { patient } = record;
  const alerts = patient.alerts;
  const hasAlerts = alerts.allergies.length + alerts.conditions.length + alerts.medications.length > 0;
  const base = `/patients/${patient.id}`;
  const hasPlans = getPack(pack).widgets.includes("treatment_plan") || (plans?.length ?? 0) > 0;
  const tabs = [
    ["notes", t("tabs.notes")],
    ["tests", t("tabs.tests")],
    ["forms", t("tabs.forms")],
    ["prescriptions", t("tabs.prescriptions")],
    ...(getPack(pack).widgets.includes("tooth_chart") ? ([["dental", t("tabs.dental")]] as const) : []),
    ...(getPack(pack).widgets.includes("exercises") ? ([["exercises", t("tabs.exercises")]] as const) : []),
    ...(getPack(pack).widgets.includes("body_chart") ? ([["body", t("tabs.body")]] as const) : []),
    ...(getPack(pack).widgets.includes("photo_series") ? ([["photos", t("tabs.photos")]] as const) : []),
    ["progress", t("tabs.progress")],
    ...(hasPlans ? ([["plan", t("tabs.plan")]] as const) : []),
    ["files", t("tabs.files")],
  ] as const;
  const pendingTests = record.orders.filter(
    (o) => o.status === "requested" || o.status === "scheduled",
  ).length;
  const fileById = new Map(record.files.map((f) => [f.id, f]));

  // Notes grouped by visit day; amendments sit under the note they correct.
  const byDay = new Map<string, Record["notes"]>();
  for (const n of record.notes) byDay.set(n.visitDate, [...(byDay.get(n.visitDate) ?? []), n]);

  return (
    <Page>
      <Link href="/patients" className="text-[14px] text-muted hover:text-ink">
        ‹ {tp("title")}
      </Link>
      <header className="mt-2">
        <p className="text-[13px] text-muted">
          {tp("fileNo")} <span className="num">{patient.fileNo}</span>
        </p>
        <h1 className="text-[22px] font-semibold">
          {locale === "en" && patient.nameEn ? patient.nameEn : patient.nameAr}
        </h1>
      </header>
      {hasAlerts && (
        <section aria-label={tp("alerts")} className="mt-3 rounded-card bg-red-bg px-4 py-2.5 text-[14px]">
          {alerts.allergies.length > 0 && (
            <p className="font-medium text-red-text">
              {tp("allergiesLabel")}: {alerts.allergies.join("، ")}
            </p>
          )}
          {(alerts.conditions.length > 0 || alerts.medications.length > 0) && (
            <p className="mt-0.5 text-ink-2">
              {[
                alerts.conditions.length ? `${tp("conditions")}: ${alerts.conditions.join("، ")}` : null,
                alerts.medications.length ? `${tp("medications")}: ${alerts.medications.join("، ")}` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </section>
      )}

      <section
        aria-label={t("details")}
        className="mt-5 grid grid-cols-2 rounded-card border border-line bg-surface text-[15px] max-sm:[&>*:nth-child(n+3)]:border-t max-sm:[&>*:nth-child(even)]:border-s max-sm:[&>*]:border-line sm:grid-cols-4 sm:[&>*+*]:border-s sm:[&>*+*]:border-line"
      >
        <div className="p-4">
          <p className="text-[13px] text-muted">{t("summary.next")}</p>
          <p className="num font-medium">
            {summary.next
              ? `${formatDate(summary.next.at, locale, { weekday: true, withYear: false })} · ${formatTime(summary.next.at, locale)}`
              : t("summary.none")}
          </p>
          {summary.next && <p className="truncate text-[14px] text-muted">{summary.next.service}</p>}
        </div>
        <div className="p-4">
          <p className="text-[13px] text-muted">{t("summary.last")}</p>
          <p className="num">{summary.last ? formatDate(summary.last.at, locale) : t("summary.none")}</p>
        </div>
        {summary.balanceFils !== null && (
          <div className="p-4">
            <p className="text-[13px] text-muted">{t("summary.balance")}</p>
            <p className={`num font-semibold ${summary.balanceFils > 0 ? "text-amber-text" : ""}`}>
              {formatMoney(summary.balanceFils, locale)}
            </p>
          </div>
        )}
        <div className="p-4">
          <p className="text-[13px] text-muted">{tp("phone")}</p>
          <p dir="ltr" className="num text-start">
            {formatPhone(patient.phone)}
          </p>
          <p className="num text-[14px] text-muted">
            {[patient.sex ? tp(patient.sex) : null, patient.dob ? formatAge(patient.dob, now, locale) : null]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      </section>

      <div className="mt-6">
        <div className="min-w-0">
          <nav
            aria-label={t("tabsLabel")}
            className="mb-5 flex gap-x-1 overflow-x-auto border-b border-line [scrollbar-width:none]"
          >
            {tabs.map(([key, label]) => (
              <Link
                key={key}
                href={`${base}?tab=${key}`}
                aria-current={key === tab ? "page" : undefined}
                className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-[15px] ${key === tab ? "border-brand font-medium text-ink" : "border-transparent text-muted hover:text-ink"}`}
              >
                {label}
                {key === "tests" && pendingTests > 0 && (
                  <span className="num ms-1.5 rounded-chip bg-amber-bg px-1.5 text-[13px] text-amber-text">
                    {pendingTests}
                  </span>
                )}
              </Link>
            ))}
          </nav>

          {tab === "body" && findings && (
            <BodyChart patientId={patient.id} entries={findings} canWrite={canChart} />
          )}

          {tab === "photos" && photos && (
            <PhotosTab patientId={patient.id} photos={photos} canUpload={canUpload} locale={locale} />
          )}

          {tab === "prescriptions" && prescriptions && (
            <PrescriptionsTab
              patientId={patient.id}
              patientName={locale === "en" && patient.nameEn ? patient.nameEn : patient.nameAr}
              clinicName={clinicName}
              items={prescriptions}
              canWrite={canWrite}
              locale={locale}
            />
          )}

          {tab === "exercises" && exercises && (
            <ExercisesTab
              patientId={patient.id}
              patientName={locale === "en" && patient.nameEn ? patient.nameEn : patient.nameAr}
              clinicName={clinicName}
              assignments={exercises.assignments}
              library={exercises.library}
              canWrite={canChart}
              locale={locale}
            />
          )}

          {tab === "dental" && chart && (
            <div className="flex flex-col gap-6">
              <DentalRecord
                patientId={patient.id}
                entries={chart}
                conditions={dentalExtra?.conditions ?? []}
                canWrite={canChart}
                files={dentalExtra?.files}
              />
              {dentalExtra && (
                <LabOrders
                  patientId={patient.id}
                  orders={dentalExtra.labs}
                  canWrite={canChart}
                  today={dentalExtra.today}
                />
              )}
            </div>
          )}

          {tab === "plan" && plans && (
            <PlansTab
              patientId={patient.id}
              plans={plans}
              canWrite={canChart}
              dental={pack === "dental"}
              patient={{
                id: patient.id,
                nameAr: patient.nameAr,
                nameEn: patient.nameEn,
                phone: patient.phone,
                fileNo: patient.fileNo,
                allergies: alerts.allergies,
              }}
              locale={locale}
            />
          )}

          {tab === "progress" && progress && (
            <ProgressTab
              patientId={patient.id}
              pack={progress.pack}
              series={progress.series}
              canWrite={canWrite}
              locale={locale}
            />
          )}

          {tab === "forms" && forms && (
            <FormsTab
              patientId={patient.id}
              forms={forms}
              memberId={memberId}
              canWrite={canWrite}
              locale={locale}
            />
          )}

          {tab === "notes" && (
            <section className="mt-5 flex flex-col gap-6">
              {canWrite && <NoteComposer patientId={patient.id} />}
              {record.notes.length === 0 && <p className="text-muted">{t("notes.empty")}</p>}
              {[...byDay.entries()].map(([day, notes]) => (
                <div key={day}>
                  <h2 className="num text-[14px] font-semibold text-muted">
                    {formatDate(localToUtc(day, 12 * 60), locale, { weekday: true })}
                  </h2>
                  <ul className="mt-2 flex flex-col gap-3">
                    {notes.map((n) => (
                      <li
                        key={n.id}
                        className={`rounded-card border px-4 py-3 ${n.amendsNoteId ? "border-amber-line bg-amber-bg" : "border-line bg-surface"}`}
                      >
                        <p className="whitespace-pre-wrap text-[15px]">{n.body}</p>
                        <p className="mt-2 text-[13px] text-muted">
                          {n.authorName} · <span className="num">{formatTime(n.createdAt, locale)}</span> ·{" "}
                          {n.signedAt ? t("notes.signed") : t("notes.draft")}
                          {n.amendsNoteId && <> · {t("notes.amendment")}</>}
                        </p>
                        <NoteActions
                          id={n.id}
                          body={n.body}
                          signed={Boolean(n.signedAt)}
                          isAuthor={n.authorId === memberId}
                          canWrite={canWrite}
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          )}

          {tab === "tests" && (
            <section className="mt-5 flex flex-col gap-5">
              {canWrite && <OrderForm patientId={patient.id} />}
              {!canSeeResults ? (
                <p className="text-muted">{t("orders.hidden")}</p>
              ) : record.orders.length === 0 ? (
                <p className="text-muted">{t("orders.empty")}</p>
              ) : (
                <ul className="divide-y divide-line-soft border-y border-line">
                  {record.orders.map((o) => {
                    const overdue = isOverdue(o, now);
                    return (
                      <li key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                        <span className="flex-1">
                          <span className="block text-[16px] font-medium">{o.name}</span>
                          <span className="block text-[13px] text-muted">
                            {t(`orders.types.${o.type}`)}
                            {o.dueAt && <> · {t("orders.dueOn", { date: formatDate(o.dueAt, locale) })}</>}
                          </span>
                        </span>
                        <span
                          className={`text-[14px] ${overdue ? "font-medium text-amber-text" : "text-muted"}`}
                        >
                          {overdue ? t("orders.overdue") : t(`orders.status.${o.status}`)}
                        </span>
                        {(o.status === "requested" || o.status === "scheduled") && canUpload && (
                          <UploadButton
                            patientId={patient.id}
                            orderId={o.id}
                            kind="pdf"
                            label={t("orders.uploadResult")}
                            className={secondary}
                          />
                        )}
                        {o.resultFileId && fileById.has(o.resultFileId) && (
                          <OpenFileButton
                            fileId={o.resultFileId}
                            label={t("orders.viewResult")}
                            className={secondary}
                          />
                        )}
                        {o.status === "result_uploaded" && canWrite && (
                          <ReviewButton id={o.id}>{t("orders.markReviewed")}</ReviewButton>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          {tab === "files" && (
            <section className="mt-5 flex flex-col gap-5">
              {canWrite && (
                // One button per shown folder, in the clinic's order (Settings › File folders).
                <div className="flex flex-wrap gap-2">
                  {(folders ?? [])
                    .filter((f) => !f.hidden)
                    .map((f) => (
                      <UploadButton
                        key={f.id}
                        patientId={patient.id}
                        folderId={f.id}
                        kind={f.preset ?? "other"}
                        label={`+ ${folderName(f)}`}
                        className={secondary}
                      />
                    ))}
                </div>
              )}
              {record.files.length === 0 ? (
                <p className="text-muted">{t("files.empty")}</p>
              ) : (
                // One group per folder, in the clinic's order, newest first inside each. A hidden folder still shows the
                // files already in it.
                (folders ?? []).map((folder) => {
                  const group = record.files.filter((f) => folderOf(f, folders ?? []) === folder.id);
                  if (group.length === 0) return null;
                  return (
                    <div key={folder.id}>
                      <h3 className="mb-2 text-[15px] font-semibold">
                        {folderName(folder)}{" "}
                        <span className="num font-normal text-muted">
                          ({formatNumber(group.length, locale)})
                        </span>
                      </h3>
                      <ul className="divide-y divide-line-soft border-y border-line">
                        {group.map((f) => (
                          <li key={f.id} className="flex flex-wrap items-center gap-4 py-3">
                            <span className="flex-1">
                              <span className="block text-[15px] font-medium">
                                {f.originalName ?? t(`files.kinds.${f.kind}`)}
                              </span>
                              <span className="num block text-[13px] text-muted">
                                {f.uploadedAt ? formatDate(f.uploadedAt, locale) : ""} ·{" "}
                                {Math.max(1, Math.round(f.sizeBytes / 1024))} KB
                              </span>
                            </span>
                            {canWrite && (
                              <MoveFileSelect
                                fileId={f.id}
                                current={folder.id}
                                folders={(folders ?? [])
                                  .filter((x) => !x.hidden || x.id === folder.id)
                                  .map((x) => ({ id: x.id, name: folderName(x), hidden: x.hidden }))}
                              />
                            )}
                            <OpenFileButton fileId={f.id} label={t("files.open")} className={secondary} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })
              )}
            </section>
          )}
        </div>
      </div>
    </Page>
  );
}
