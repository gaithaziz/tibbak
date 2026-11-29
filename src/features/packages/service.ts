import { and, asc, desc, eq, gte, isNull, lt, or, sql } from "drizzle-orm";
import { addInvoiceItem } from "@/features/billing/service";
import { audit } from "@/server/audit";
import type { Tx } from "@/server/db";
import { packageUses, packages, patients, services } from "@/server/db/schema";
import { can } from "@/server/permissions/can";
import { ForbiddenError } from "@/server/permissions/errors";
import type { RoleKey } from "@/server/permissions/matrix";
import { addDays, dateKeyOf } from "@/lib/tz";

export type Actor = { clinicId: string; userId: string; memberId: string; role: RoleKey };

const base = (a: Actor) => ({ clinicId: a.clinicId, actorUserId: a.userId, actorRole: a.role });
const asMember = (a: Actor) => ({ id: a.memberId, role: a.role });

/** A package is usable while it has sessions left, isn't cancelled and hasn't expired (the expiry day itself counts). */
function usable(today: string) {
  return and(
    isNull(packages.cancelledAt),
    lt(packages.sessionsUsed, packages.sessionsTotal),
    or(isNull(packages.expiresOn), gte(packages.expiresOn, today)),
  );
}

export type SellInput = {
  patientId: string;
  serviceId: string;
  sessions: number;
  priceFils: number;
  validDays: number | null;
};
export type SellResult =
  { ok: true; id: string; invoiceId: string } | { ok: false; error: "not_found" | "invalid" };

/** Sells a package: records it and puts its price on the patient's open invoice. Needs the right to collect payments. */
export async function sellPackage(tx: Tx, a: Actor, input: SellInput, now = new Date()): Promise<SellResult> {
  if (!can(asMember(a), "payments.collect", { mode: "write" })) throw new ForbiddenError();
  if (!Number.isInteger(input.sessions) || input.sessions < 1 || input.sessions > 100)
    return { ok: false, error: "invalid" };
  if (!Number.isInteger(input.priceFils) || input.priceFils < 0 || input.priceFils > 100_000_000)
    return { ok: false, error: "invalid" };
  if (
    input.validDays !== null &&
    (!Number.isInteger(input.validDays) || input.validDays < 1 || input.validDays > 1000)
  )
    return { ok: false, error: "invalid" };
  const [patient] = await tx
    .select({ id: patients.id })
    .from(patients)
    .where(and(eq(patients.id, input.patientId), isNull(patients.deletedAt)));
  const [service] = await tx.select().from(services).where(eq(services.id, input.serviceId));
  if (!patient || !service) return { ok: false, error: "not_found" };
  const invoiceId = await addInvoiceItem(tx, a, {
    patientId: patient.id,
    serviceId: null,
    appointmentId: null,
    description: `${service.nameAr} × ${input.sessions}`,
    qty: 1,
    unitPriceFils: input.priceFils,
  });
  const [row] = await tx
    .insert(packages)
    .values({
      clinicId: a.clinicId,
      patientId: patient.id,
      serviceId: service.id,
      sessionsTotal: input.sessions,
      priceFils: input.priceFils,
      expiresOn: input.validDays ? addDays(dateKeyOf(now), input.validDays) : null,
      invoiceId,
      createdBy: a.memberId,
    })
    .returning({ id: packages.id });
  await audit(tx, {
    ...base(a),
    action: "package.sell",
    entity: "package",
    entityId: row.id,
    patientId: patient.id,
  });
  return { ok: true, id: row.id, invoiceId };
}

/**
 * Ending a session uses one from the patient's package for that service (the one expiring first), so the visit is not
 * billed again. Returns true when a session was used. Idempotent per appointment.
 */
export async function consumePackageSession(
  tx: Tx,
  who: Actor,
  visit: { appointmentId: string; patientId: string; serviceId: string },
  now = new Date(),
): Promise<boolean> {
  const [done] = await tx
    .select({ id: packageUses.id })
    .from(packageUses)
    .where(eq(packageUses.appointmentId, visit.appointmentId));
  if (done) return true;
  const [pkg] = await tx
    .select()
    .from(packages)
    .where(
      and(
        eq(packages.patientId, visit.patientId),
        eq(packages.serviceId, visit.serviceId),
        usable(dateKeyOf(now)),
      ),
    )
    .orderBy(sql`${packages.expiresOn} asc nulls last`, asc(packages.createdAt))
    .limit(1)
    .for("update");
  if (!pkg) return false;
  await tx
    .update(packages)
    .set({ sessionsUsed: pkg.sessionsUsed + 1 })
    .where(eq(packages.id, pkg.id));
  await tx
    .insert(packageUses)
    .values({ clinicId: who.clinicId, packageId: pkg.id, appointmentId: visit.appointmentId });
  await audit(tx, {
    ...base(who),
    action: "package.use",
    entity: "package",
    entityId: pkg.id,
    patientId: visit.patientId,
  });
  return true;
}

export type PackageView = {
  id: string;
  serviceId: string;
  serviceName: string;
  sessionsTotal: number;
  sessionsUsed: number;
  expiresOn: string | null;
  cancelled: boolean;
  expired: boolean;
  priceFils: number;
};

/** The patient's packages, newest first, with their state. Visible to anyone who can see the patient panel. */
export async function listPackages(tx: Tx, patientId: string, now = new Date()): Promise<PackageView[]> {
  const today = dateKeyOf(now);
  const rows = await tx
    .select({ p: packages, serviceName: services.nameAr })
    .from(packages)
    .innerJoin(services, eq(services.id, packages.serviceId))
    .where(eq(packages.patientId, patientId))
    .orderBy(desc(packages.createdAt));
  return rows.map(({ p, serviceName }) => ({
    id: p.id,
    serviceId: p.serviceId,
    serviceName,
    sessionsTotal: p.sessionsTotal,
    sessionsUsed: p.sessionsUsed,
    expiresOn: p.expiresOn,
    cancelled: p.cancelledAt !== null,
    expired: p.expiresOn !== null && p.expiresOn < today,
    priceFils: p.priceFils,
  }));
}
