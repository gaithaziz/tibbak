import { PageSkeleton } from "@/components/ui/page";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { listPatientAppointments } from "@/features/appointments/service";
import { patientBalance } from "@/features/billing/service";
import { getRecord, type Actor, clinicalAccess } from "@/features/clinical/service";
import { availableTemplates, listEntries } from "@/features/forms/service";
import { listSeries } from "@/features/measurements/service";
import { listPlans } from "@/features/plans/service";
import { dateKeyOf } from "@/lib/tz";
import { listChartEntries, listConditions, listLabOrders, listToothFiles } from "@/features/dental/service";
import { listAssignments, listLibrary } from "@/features/exercises/service";
import { listPrescriptions } from "@/features/prescriptions/service";
import { listFindings } from "@/features/body/service";
import { listPhotos } from "@/features/body/photos";
import { RecordView } from "@/features/clinical/record-view";
import { listFolders } from "@/features/files/folders";
import { listRemoved, removableIds, type RemovableKind } from "@/features/records/removal";
import { StaffGate } from "@/features/staff/staff-gate";
import { withTenant } from "@/server/db";
import { can, grantOf } from "@/server/permissions/can";

export async function generateMetadata() {
  const t = await getTranslations("Clinical");
  return { title: t("title") };
}

export default function RecordPage({ params, searchParams }: PageProps<"/[locale]/patients/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Record params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Record({
  params,
  searchParams,
}: Pick<PageProps<"/[locale]/patients/[id]">, "params" | "searchParams">) {
  const { id } = await params;
  const patientId = z.uuid().safeParse(id);
  if (!patientId.success) notFound();
  const { tab } = z
    .object({
      tab: z
        .enum([
          "notes",
          "tests",
          "files",
          "forms",
          "progress",
          "plan",
          "dental",
          "exercises",
          "prescriptions",
          "body",
          "photos",
        ])
        .catch("notes"),
    })
    .parse(await searchParams);

  return (
    // Receptionists and accountants have no clinical grant: they get the access message, never the record.
    <StaffGate active="patients" allowed={(ctx) => grantOf(ctx.member, "clinical.view_edit") !== undefined}>
      {async (ctx, locale) => {
        const actor: Actor = {
          clinicId: ctx.clinic.id,
          userId: ctx.user.id,
          memberId: ctx.member.id,
          role: ctx.member.role,
        };
        const t = await getTranslations("Clinical");
        // A doctor outside their own patients gets "no access" (not a 404), so they know why.
        const data = await withTenant(ctx.clinic.id, async (tx) => {
          if (!(await clinicalAccess(tx, actor, patientId.data, "read"))) return "forbidden" as const;
          const record = await getRecord(tx, actor, patientId.data);
          // Read-only sessions (lapsed clinic, view-only support) see no add or edit controls anywhere.
          const canWrite = !ctx.member.readOnly && (await clinicalAccess(tx, actor, patientId.data, "write"));
          return {
            record,
            canWrite,
            appts: can(ctx.member, "appointments.view_book", { ownedByMember: true })
              ? await listPatientAppointments(
                  tx,
                  {
                    clinicId: actor.clinicId,
                    userId: actor.userId,
                    memberId: actor.memberId,
                    role: actor.role,
                  },
                  patientId.data,
                  30,
                )
              : [],
            balance: can(ctx.member, "payments.collect", { mode: "write" })
              ? await patientBalance(tx, patientId.data)
              : null,
            findings: tab === "body" ? await listFindings(tx, actor, patientId.data) : null,
            photos: tab === "photos" ? await listPhotos(tx, actor, patientId.data) : null,
            folders: tab === "files" ? await listFolders(tx, actor) : null,
            prescriptions:
              tab === "prescriptions" ? await listPrescriptions(tx, actor, patientId.data) : null,
            exercises:
              tab === "exercises"
                ? {
                    assignments: await listAssignments(tx, actor, patientId.data),
                    library: await listLibrary(tx, actor),
                  }
                : null,
            chart: tab === "dental" ? await listChartEntries(tx, actor, patientId.data) : null,
            toothFiles: tab === "dental" ? await listToothFiles(tx, actor, patientId.data) : null,
            labOrders: tab === "dental" ? await listLabOrders(tx, actor, patientId.data) : null,
            conditions: tab === "dental" ? await listConditions(tx, actor) : null,
            plans: tab === "plan" ? await listPlans(tx, actor, patientId.data) : null,
            series: tab === "progress" ? await listSeries(tx, actor, patientId.data) : null,
            forms:
              tab === "forms"
                ? {
                    entries: await listEntries(tx, actor, patientId.data),
                    templates: await availableTemplates(tx, ctx.clinic.id),
                  }
                : null,
          };
        });
        if (data === "forbidden") {
          return (
            <main className="mx-auto w-full max-w-3xl px-4 sm:px-8 py-16 text-center">
              <h1 className="text-[20px] font-semibold">{t("noAccess.title")}</h1>
              <p className="mt-1 text-muted">{t("noAccess.body")}</p>
            </main>
          );
        }
        if (!data.record) notFound();
        const record = data.record;
        // Which entries on this tab this person may remove, and (owner only) what was removed from it.
        const shown: [RemovableKind, string[]][] = [
          ["note", tab === "notes" ? record.notes.map((n) => n.id) : []],
          [
            "order",
            tab === "tests" ? record.orders.map((o) => o.id) : (data.labOrders ?? []).map((o) => o.id),
          ],
          ["file", tab === "files" ? record.files.map((f) => f.id) : (data.photos ?? []).map((p) => p.id)],
          ["form", (data.forms?.entries ?? []).map((e) => e.id)],
          ["body_finding", (data.findings ?? []).map((f) => f.id)],
          ["exercise", (data.exercises?.assignments ?? []).map((x) => x.id)],
          ["dental_finding", (data.chart ?? []).map((e) => e.id)],
          ["plan", (data.plans ?? []).map((p) => p.id)],
          ["plan_item", (data.plans ?? []).flatMap((p) => p.items.map((i) => i.id))],
        ];
        const REMOVED_KINDS: Record<typeof tab, RemovableKind[]> = {
          notes: ["note"],
          tests: ["order"],
          files: ["file"],
          forms: ["form"],
          progress: ["measurement"],
          plan: ["plan", "plan_item"],
          dental: ["dental_finding", "order"],
          exercises: ["exercise"],
          prescriptions: [],
          body: ["body_finding"],
          photos: ["file"],
        };
        const removal = await withTenant(ctx.clinic.id, async (tx) => {
          const ids: string[] = [];
          for (const [kind, list] of shown)
            ids.push(...(await removableIds(tx, actor, kind, list, data.canWrite)));
          return { ids, removed: await listRemoved(tx, actor, patientId.data, REMOVED_KINDS[tab]) };
        });
        return (
          <RecordView
            record={data.record}
            tab={tab}
            locale={locale}
            memberId={ctx.member.id}
            canWrite={data.canWrite}
            removal={removal}
            summary={(() => {
              const now = new Date();
              const upcoming = data.appts
                .filter((a) => a.startsAt > now && (a.status === "booked" || a.status === "confirmed"))
                .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())[0];
              const last = data.appts.find((a) => a.status === "completed");
              return {
                next: upcoming ? { at: upcoming.startsAt, service: upcoming.serviceName } : null,
                last: last ? { at: last.startsAt, service: last.serviceName } : null,
                balanceFils: data.balance,
              };
            })()}
            forms={data.forms}
            findings={data.findings?.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })) ?? null}
            photos={data.photos}
            folders={data.folders}
            prescriptions={data.prescriptions}
            exercises={data.exercises}
            clinicName={locale === "en" && ctx.clinic.nameEn ? ctx.clinic.nameEn : ctx.clinic.nameAr}
            chart={data.chart?.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })) ?? null}
            dentalExtra={
              data.toothFiles && data.labOrders
                ? {
                    files: data.toothFiles.map((f) => ({ ...f, createdAt: f.createdAt.toISOString() })),
                    conditions: data.conditions ?? [],
                    labs: data.labOrders.map((o) => ({
                      id: o.id,
                      name: o.name,
                      labName: o.labName,
                      tooth: o.tooth,
                      dueAt: o.dueAt?.toISOString() ?? null,
                      sentOn: o.sentOn,
                      receivedOn: o.receivedOn,
                    })),
                    today: dateKeyOf(new Date()),
                  }
                : null
            }
            plans={data.plans}
            pack={ctx.clinic.specialtyPack}
            canChart={can(ctx.member, "chart.view_edit", { mode: "write" })}
            progress={data.series ? { series: data.series, pack: ctx.clinic.specialtyPack } : null}
            canUpload={can(ctx.member, "orders.results", { mode: "upload" })}
            canSeeResults={can(ctx.member, "orders.results", { mode: "read" })}
            now={new Date()}
          />
        );
      }}
    </StaffGate>
  );
}
