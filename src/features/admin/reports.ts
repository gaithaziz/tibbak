import { and, desc, eq, gte, isNull, sql } from "drizzle-orm";
import type { Db } from "@/server/db";
import { appointments, clinics, messages, patients, subscriptionPayments } from "@/server/db/schema";

/**
 * The super-admin reports (docs/PLANS-PRO-ADMIN-PLAN.md, phase 3). Counts and sums only: the platform role can read
 * a few non-personal columns of appointments, messages and patients (grants migration 0050), never who or what.
 */

export type MonthRow = { month: string; fils: number; payments: number; newClinics: number };

/** Money collected and clinics created per month (Amman calendar), for the last `months` months, oldest first. */
export async function monthly(db: Db, now: Date, months = 12): Promise<MonthRow[]> {
  const keys: string[] = [];
  const amman = new Date(now.getTime() + 3 * 3_600_000);
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(amman.getUTCFullYear(), amman.getUTCMonth() - i, 1));
    keys.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  const month = (col: unknown) => sql<string>`to_char(${col} at time zone 'Asia/Amman', 'YYYY-MM')`;
  const [paid, created] = await Promise.all([
    db
      .select({
        month: month(subscriptionPayments.createdAt),
        fils: sql<number>`coalesce(sum(${subscriptionPayments.amountFils}), 0)`,
        n: sql<number>`count(*)`,
      })
      .from(subscriptionPayments)
      .groupBy(month(subscriptionPayments.createdAt)),
    db
      .select({ month: month(clinics.createdAt), n: sql<number>`count(*)` })
      .from(clinics)
      .groupBy(month(clinics.createdAt)),
  ]);
  const byMonth = new Map(paid.map((r) => [r.month, r]));
  const newBy = new Map(created.map((r) => [r.month, Number(r.n)]));
  return keys.map((k) => ({
    month: k,
    fils: Number(byMonth.get(k)?.fils ?? 0),
    payments: Number(byMonth.get(k)?.n ?? 0),
    newClinics: newBy.get(k) ?? 0,
  }));
}

/**
 * Monthly recurring revenue: for each clinic that is active and paid up, its latest payment spread over the months it
 * covered (a yearly payment counts as a twelfth a month).
 */
export async function monthlyRecurringFils(db: Db, now: Date): Promise<number> {
  const rows = await db
    .select({
      clinicId: subscriptionPayments.clinicId,
      fils: subscriptionPayments.amountFils,
      months: subscriptionPayments.months,
    })
    .from(subscriptionPayments)
    .innerJoin(clinics, eq(clinics.id, subscriptionPayments.clinicId))
    .where(and(eq(clinics.status, "active"), gte(clinics.paidUntil, now)))
    .orderBy(desc(subscriptionPayments.createdAt));
  const seen = new Set<string>();
  let total = 0;
  for (const r of rows) {
    if (seen.has(r.clinicId)) continue;
    seen.add(r.clinicId);
    total += Math.round(Number(r.fils) / Math.max(1, r.months));
  }
  return total;
}

export type ClinicUsage = { appointments: number; online: number; reminders: number; newPatients: number };

/** Activity per clinic since `since`: appointments made, of which online, reminders sent, new patients. */
export async function usageByClinic(
  db: Db,
  since: Date,
  clinicId?: string,
): Promise<Map<string, ClinicUsage>> {
  const only = <T extends { clinicId: unknown }>(t: T) =>
    clinicId ? eq(t.clinicId as never, clinicId) : undefined;
  const [appts, sent, newPatients] = await Promise.all([
    db
      .select({
        clinicId: appointments.clinicId,
        n: sql<number>`count(*)`,
        online: sql<number>`count(*) filter (where ${appointments.source} = 'online')`,
      })
      .from(appointments)
      .where(and(gte(appointments.createdAt, since), isNull(appointments.deletedAt), only(appointments)))
      .groupBy(appointments.clinicId),
    db
      .select({ clinicId: messages.clinicId, n: sql<number>`count(*)` })
      .from(messages)
      .where(and(gte(messages.sentAt, since), only(messages)))
      .groupBy(messages.clinicId),
    db
      .select({ clinicId: patients.clinicId, n: sql<number>`count(*)` })
      .from(patients)
      .where(and(gte(patients.createdAt, since), isNull(patients.deletedAt), only(patients)))
      .groupBy(patients.clinicId),
  ]);
  const out = new Map<string, ClinicUsage>();
  const row = (id: string) => {
    let r = out.get(id);
    if (!r) out.set(id, (r = { appointments: 0, online: 0, reminders: 0, newPatients: 0 }));
    return r;
  };
  for (const a of appts)
    Object.assign(row(a.clinicId), { appointments: Number(a.n), online: Number(a.online) });
  for (const m of sent) row(m.clinicId).reminders = Number(m.n);
  for (const p of newPatients) row(p.clinicId).newPatients = Number(p.n);
  return out;
}

export const EMPTY_USAGE: ClinicUsage = { appointments: 0, online: 0, reminders: 0, newPatients: 0 };
