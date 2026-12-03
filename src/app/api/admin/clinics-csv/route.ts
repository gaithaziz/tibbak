import { adminAudit } from "@/features/admin/access";
import { EMPTY_USAGE, usageByClinic } from "@/features/admin/reports";
import { listClinics } from "@/features/admin/service";
import { getAdminContext } from "@/server/admin-session";
import { platformDb } from "@/server/db/platform";

const GB = 1024 ** 3;

/** RFC 4180 cell: quoted when it holds a comma, quote or line break; a leading = + - @ is neutralised for spreadsheets. */
function cell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

/** The clinic list with its figures as CSV, for the platform admin only (counts, no patient data). Audited. */
export async function GET() {
  const ctx = await getAdminContext();
  if (ctx.kind !== "ok") return new Response(null, { status: 403 });
  const db = platformDb();
  const now = new Date();
  const [rows, usage] = await Promise.all([
    listClinics(db),
    usageByClinic(db, new Date(now.getTime() - 30 * 86_400_000)),
  ]);
  await adminAudit(db, { actorUserId: ctx.user.id, action: "admin.export_clinics", entity: "platform" });
  const head = [
    "slug",
    "name_ar",
    "name_en",
    "plan",
    "status",
    "created",
    "trial_ends",
    "paid_until",
    "practitioners",
    "practitioner_limit",
    "staff",
    "patients",
    "storage_gb",
    "last_activity",
    "appointments_30d",
    "online_bookings_30d",
    "reminders_sent_30d",
    "new_patients_30d",
    "contact_phone",
  ];
  const lines = rows.map((r) => {
    const u = usage.get(r.id) ?? EMPTY_USAGE;
    return [
      r.slug,
      r.nameAr,
      r.nameEn,
      r.plan,
      r.status,
      day(r.createdAt),
      day(r.trialEndsAt),
      day(r.paidUntil),
      r.practitioners,
      r.practitionerLimit ?? "",
      r.staff,
      r.patients,
      (r.storageBytes / GB).toFixed(2),
      day(r.lastActivity),
      u.appointments,
      u.online,
      u.reminders,
      u.newPatients,
      r.contactPhone,
    ]
      .map(cell)
      .join(",");
  });
  // A BOM so Excel opens the Arabic names correctly.
  const csv = "﻿" + [head.join(","), ...lines].join("\r\n") + "\r\n";
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="tebbdesk-clinics-${day(now)}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
