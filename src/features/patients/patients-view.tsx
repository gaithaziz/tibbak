import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { isOverdue } from "@/features/clinical/rules";
import { UploadButton } from "@/features/clinical/upload-button";
import { CollectDialog } from "@/features/billing/collect-dialog";
import { formatAge, formatDate, formatFileNo, formatMoney, formatNumber, formatPhone } from "@/lib/format";
import type { Locale } from "@/i18n/routing";
import type { patients } from "@/server/db/schema";
import { can } from "@/server/permissions/can";
import type { RoleKey } from "@/server/permissions/matrix";
import { DeletePatientButton } from "./delete-button";
import { PatientFormDialog, type EditablePatient } from "./patient-form";

type PatientRow = typeof patients.$inferSelect;

const primaryButton = "rounded-button bg-brand px-4 py-2 font-medium text-white hover:bg-brand-hover";

export function toEditable(p: PatientRow): EditablePatient {
  return {
    id: p.id,
    nameAr: p.nameAr,
    nameEn: p.nameEn,
    phoneDisplay: formatPhone(p.phone),
    sex: p.sex,
    dob: p.dob,
    nationalId: p.nationalId,
    allergies: p.alerts.allergies,
    conditions: p.alerts.conditions,
    medications: p.alerts.medications,
    whatsappOptIn: p.whatsappOptIn,
  };
}

function hrefFor(q: string, page: number, open?: string) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  if (open) params.set("p", open);
  const qs = params.toString();
  return qs ? `/patients?${qs}` : "/patients";
}

export async function PatientList({
  rows,
  q,
  page,
  hasNext,
  locale,
}: {
  rows: PatientRow[];
  q: string;
  page: number;
  hasNext: boolean;
  locale: Locale;
}) {
  const t = await getTranslations("Patients");
  const looksLikePhone = /^[\d٠-٩\s+]{6,}$/.test(q);
  return (
    <section className="mx-auto w-full max-w-5xl px-4 sm:px-8 py-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[22px] font-semibold">{t("title")}</h1>
        <div className="flex-1" />
        <form action="/patients" role="search" className="flex">
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchLabel")}
            className="w-72 rounded-button border border-line-strong px-3 py-2 text-start focus:border-brand"
          />
        </form>
        <PatientFormDialog
          mode="create"
          triggerClassName={primaryButton}
          initialPhone={looksLikePhone ? q : undefined}
        />
      </div>

      {rows.length === 0 ? (
        <div className="mt-16 text-center">
          <h2 className="text-[17px] font-semibold">{q ? t("noResults.title") : t("empty.title")}</h2>
          <p className="mt-1 text-muted">{q ? t("noResults.body") : t("empty.body")}</p>
          {q && looksLikePhone && (
            <div className="mt-4 flex justify-center">
              <PatientFormDialog mode="create" triggerClassName={primaryButton} initialPhone={q} />
            </div>
          )}
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-line-soft border-y border-line">
          {rows.map((p) => (
            <li key={p.id}>
              <Link
                href={hrefFor(q, page, p.id)}
                className="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-1 px-2 py-2 hover:bg-surface-3"
              >
                <span className="num w-14 text-[13px] text-muted">{formatFileNo(p.fileNo, locale)}</span>
                <span className="min-w-0 flex-1 basis-40 text-[15px] font-medium">
                  {locale === "en" && p.nameEn ? p.nameEn : p.nameAr}
                </span>
                {p.alerts.allergies.length > 0 && (
                  <span className="rounded-chip bg-red-bg px-2 py-0.5 text-[12px] text-red-text">
                    {t("allergyChip", { list: p.alerts.allergies.join("، ") })}
                  </span>
                )}
                <span dir="ltr" className="num text-start text-[14px] text-ink-2 sm:w-32 sm:text-end">
                  {formatPhone(p.phone)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {(page > 1 || hasNext) && (
        <nav aria-label={t("pagination")} className="mt-4 flex items-center justify-between text-[13px]">
          {page > 1 ? (
            <Link href={hrefFor(q, page - 1)} className="text-muted hover:text-ink">
              {t("prev")}
            </Link>
          ) : (
            <span />
          )}
          <span className="num text-muted">{formatNumber(page, locale)}</span>
          {hasNext ? (
            <Link href={hrefFor(q, page + 1)} className="text-muted hover:text-ink">
              {t("next")}
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </section>
  );
}

/** Quick view slid in from the end side (docs/DESIGN.md › Layout, PLAN.md §7 › Patient side panel). */
export async function PatientPanel({
  patient,
  role,
  memberId,
  balanceFils,
  pendingOrders,
  closeHref,
  locale,
}: {
  patient: PatientRow;
  role: RoleKey;
  memberId: string;
  balanceFils: number;
  pendingOrders: { id: string; name: string; dueAt: Date | null; status: string }[];
  closeHref: string;
  locale: Locale;
}) {
  const t = await getTranslations("Patients");
  const tb = await getTranslations("Billing");
  const tc = await getTranslations("Clinical");
  const member = { id: memberId, role };
  const canEdit = can(member, "patients.manage", { mode: "write" });
  const canDelete = can(member, "settings.manage", { mode: "write" });
  const clinical = can(member, "clinical.view_edit", { ownedByMember: true });
  const alerts = patient.alerts;
  const hasAlerts = alerts.allergies.length + alerts.conditions.length + alerts.medications.length > 0;
  const phoneDigits = patient.phone.replace(/\D/g, "");

  return (
    <div className="fixed inset-0 z-40">
      <Link href={closeHref} aria-label={t("close")} className="absolute inset-0 bg-black/30" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="patient-panel-title"
        className="absolute inset-y-0 end-0 flex w-full max-w-md flex-col overflow-y-auto border-s border-line bg-surface shadow-[0_24px_60px_rgba(0,0,0,.18)]"
      >
        <header className="flex items-start gap-3 border-b border-line px-6 py-5">
          <div className="flex-1">
            <p className="text-[12px] text-muted">
              {t("fileNo")} <span className="num">{formatFileNo(patient.fileNo, locale)}</span>
            </p>
            <h2 id="patient-panel-title" className="mt-0.5 text-[22px] font-semibold leading-tight">
              {locale === "en" && patient.nameEn ? patient.nameEn : patient.nameAr}
            </h2>
            <p className="mt-1 text-[13px] text-muted">
              {[
                patient.sex ? t(patient.sex) : null,
                patient.dob ? formatAge(patient.dob, new Date(), locale) : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span dir="ltr" className="num text-[15px]">
                {formatPhone(patient.phone)}
              </span>
              <a
                href={`tel:${patient.phone}`}
                className="rounded-control border border-line-strong px-2.5 py-1 text-[13px] hover:bg-surface-2"
              >
                {t("call")}
              </a>
              {patient.whatsappOptIn && (
                <a
                  href={`https://wa.me/${phoneDigits}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-control border border-wa-line bg-wa-bg px-2.5 py-1 text-[13px] text-wa-text"
                >
                  {t("whatsapp")}
                </a>
              )}
            </div>
          </div>
          {clinical && (
            <Link
              href={`/patients/${patient.id}`}
              className="rounded-control px-2 py-1 text-[13px] text-brand hover:bg-surface-2"
            >
              {t("openRecord")}
            </Link>
          )}
          <Link
            href={closeHref}
            aria-label={t("close")}
            className="rounded-control px-2 py-1 text-muted hover:bg-surface-2 hover:text-ink"
          >
            ×
          </Link>
        </header>

        {hasAlerts && (
          <section aria-label={t("alerts")} className="border-b border-line bg-red-bg px-6 py-3 text-[13px]">
            {alerts.allergies.length > 0 && (
              <p className="font-medium text-red-text">
                {t("allergiesLabel")}: {alerts.allergies.join("، ")}
              </p>
            )}
            {(alerts.conditions.length > 0 || alerts.medications.length > 0) && (
              <p className="mt-0.5 text-ink-2">
                {[
                  alerts.conditions.length ? `${t("conditions")}: ${alerts.conditions.join("، ")}` : null,
                  alerts.medications.length ? `${t("medications")}: ${alerts.medications.join("، ")}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
          </section>
        )}

        {pendingOrders.length > 0 && (
          <section aria-label={tc("orders.waiting")} className="border-b border-line px-6 py-4">
            <h3 className="text-[13px] font-semibold text-muted">{tc("orders.waiting")}</h3>
            <ul className="mt-2 flex flex-col gap-2">
              {pendingOrders.map((o) => {
                const overdue = isOverdue({ status: o.status as "requested", dueAt: o.dueAt }, new Date());
                return (
                  <li key={o.id} className="flex items-center gap-3">
                    <span className={`flex-1 text-[14px] ${overdue ? "text-amber-text" : ""}`}>
                      {o.name}
                      {overdue && <span className="ms-2 text-[12px]">{tc("orders.overdue")}</span>}
                    </span>
                    {can(member, "orders.results", { mode: "upload" }) && (
                      <UploadButton
                        patientId={patient.id}
                        orderId={o.id}
                        kind="pdf"
                        label={tc("orders.uploadResult")}
                        className="rounded-button border border-line-strong px-3 py-1.5 text-[13px] font-medium hover:bg-surface-2"
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {balanceFils > 0 && (
          <section
            aria-label={tb("balanceOwed")}
            className="flex items-center gap-3 border-b border-line px-6 py-4"
          >
            <div className="flex-1">
              <p className="text-[12px] text-muted">{tb("balanceOwed")}</p>
              <p className="num text-[20px] font-semibold text-amber-text">
                {formatMoney(balanceFils, locale)}
              </p>
            </div>
            {can(member, "payments.collect", { mode: "write" }) && (
              <CollectDialog
                patientId={patient.id}
                triggerClassName="rounded-button bg-ink px-4 py-2 font-medium text-white"
              />
            )}
          </section>
        )}

        <section className="border-b border-line px-6 py-4">
          <h3 className="text-[13px] font-semibold text-muted">{t("appointments")}</h3>
          <p className="mt-1.5 text-muted">{t("appointmentsEmpty")}</p>
        </section>

        {clinical && (
          <section className="border-b border-line px-6 py-4">
            <h3 className="text-[13px] font-semibold text-muted">{t("history")}</h3>
            <p className="mt-1.5 text-muted">{t("historyEmpty")}</p>
          </section>
        )}

        {(patient.nameEn || patient.nationalId || patient.dob) && (
          <section className="border-b border-line px-6 py-4 text-[13px] text-muted">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              {patient.nameEn && (
                <>
                  <dt>{t("nameEn")}</dt>
                  <dd dir="ltr" className="text-start text-ink">
                    {patient.nameEn}
                  </dd>
                </>
              )}
              {patient.nationalId && (
                <>
                  <dt>{t("nationalId")}</dt>
                  <dd dir="ltr" className="num text-start text-ink">
                    {patient.nationalId}
                  </dd>
                </>
              )}
              {patient.dob && (
                <>
                  <dt>{t("dob")}</dt>
                  <dd className="num text-ink">{formatDate(new Date(`${patient.dob}T12:00:00Z`), locale)}</dd>
                </>
              )}
            </dl>
          </section>
        )}

        <footer className="mt-auto flex flex-col gap-3 px-6 py-4">
          {canEdit && (
            <PatientFormDialog
              mode="edit"
              patient={toEditable(patient)}
              triggerClassName="self-start rounded-button border border-line-strong px-4 py-2 font-medium hover:bg-surface-2"
            />
          )}
          {canDelete && <DeletePatientButton id={patient.id} />}
        </footer>
      </aside>
    </div>
  );
}
