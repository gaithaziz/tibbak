import { asc, desc, eq, inArray } from "drizzle-orm";
import { assertClinical, livePatient, todaysVisit, type Actor } from "@/features/clinical/service";
import { audit } from "@/server/audit";
import type { Tx } from "@/server/db";
import { members, prescriptionItems, prescriptions, users, visits } from "@/server/db/schema";

const base = (a: Actor) => ({ clinicId: a.clinicId, actorUserId: a.userId, actorRole: a.role });

export type ItemInput = {
  drug: string;
  dose?: string | null;
  frequency?: string | null;
  duration?: string | null;
  instructions?: string | null;
};
export type Result =
  | { ok: true; id: string }
  | { ok: false; error: "not_found" | "invalid" | "already_void" | "reason_required" };

const clean = (v: string | null | undefined, max: number) => {
  const t = v?.trim() ?? "";
  return t.length > max ? null : t || undefined;
};

/** Writes a complete prescription for today's visit. Clinical write access to the patient is required. */
export async function createPrescription(
  tx: Tx,
  a: Actor,
  patientId: string,
  items: ItemInput[],
  note?: string | null,
  now = new Date(),
): Promise<Result> {
  await assertClinical(tx, a, patientId, "write");
  if (!(await livePatient(tx, patientId))) return { ok: false, error: "not_found" };
  if (items.length < 1 || items.length > 15) return { ok: false, error: "invalid" };
  const rows = items.map((i, n) => ({
    drug: clean(i.drug, 120),
    dose: clean(i.dose, 60),
    frequency: clean(i.frequency, 60),
    duration: clean(i.duration, 60),
    instructions: clean(i.instructions, 200),
    position: n + 1,
  }));
  if (
    rows.some(
      (r) =>
        !r.drug || r.dose === null || r.frequency === null || r.duration === null || r.instructions === null,
    )
  )
    return { ok: false, error: "invalid" };
  const noteText = clean(note, 300);
  if (noteText === null) return { ok: false, error: "invalid" };
  const visitId = await todaysVisit(tx, a, patientId, now);
  const [rx] = await tx
    .insert(prescriptions)
    .values({ clinicId: a.clinicId, patientId, visitId, authorId: a.memberId, note: noteText ?? null })
    .returning({ id: prescriptions.id });
  await tx.insert(prescriptionItems).values(
    rows.map((r) => ({
      clinicId: a.clinicId,
      prescriptionId: rx.id,
      position: r.position,
      drug: r.drug!,
      dose: r.dose ?? null,
      frequency: r.frequency ?? null,
      duration: r.duration ?? null,
      instructions: r.instructions ?? null,
    })),
  );
  await audit(tx, {
    ...base(a),
    action: "clinical.prescription.create",
    entity: "prescription",
    entityId: rx.id,
    patientId,
  });
  return { ok: true, id: rx.id };
}

/** Voids a prescription with a reason (anyone with clinical write access to the patient); it stays in the record. */
export async function voidPrescription(
  tx: Tx,
  a: Actor,
  id: string,
  reason: string,
  now = new Date(),
): Promise<Result> {
  const [rx] = await tx.select().from(prescriptions).where(eq(prescriptions.id, id));
  if (!rx) return { ok: false, error: "not_found" };
  await assertClinical(tx, a, rx.patientId, "write");
  if (rx.voidedAt) return { ok: false, error: "already_void" };
  const why = reason.trim();
  if (!why || why.length > 200) return { ok: false, error: "reason_required" };
  await tx.update(prescriptions).set({ voidedAt: now, voidReason: why }).where(eq(prescriptions.id, id));
  await audit(tx, {
    ...base(a),
    action: "clinical.prescription.void",
    entity: "prescription",
    entityId: id,
    patientId: rx.patientId,
    reason: why,
  });
  return { ok: true, id };
}

export type PrescriptionView = {
  id: string;
  date: string;
  authorName: string;
  note: string | null;
  voidedAt: Date | null;
  voidReason: string | null;
  items: {
    drug: string;
    dose: string | null;
    frequency: string | null;
    duration: string | null;
    instructions: string | null;
  }[];
};

export async function listPrescriptions(tx: Tx, a: Actor, patientId: string): Promise<PrescriptionView[]> {
  await assertClinical(tx, a, patientId, "read");
  const rxs = await tx
    .select({ rx: prescriptions, date: visits.date, authorName: users.name })
    .from(prescriptions)
    .innerJoin(visits, eq(visits.id, prescriptions.visitId))
    .innerJoin(members, eq(members.id, prescriptions.authorId))
    .innerJoin(users, eq(users.id, members.userId))
    .where(eq(prescriptions.patientId, patientId))
    .orderBy(desc(visits.date), desc(prescriptions.createdAt));
  const items = rxs.length
    ? await tx
        .select()
        .from(prescriptionItems)
        .where(
          inArray(
            prescriptionItems.prescriptionId,
            rxs.map((r) => r.rx.id),
          ),
        )
        .orderBy(asc(prescriptionItems.position))
    : [];
  return rxs.map(({ rx, date, authorName }) => ({
    id: rx.id,
    date,
    authorName,
    note: rx.note,
    voidedAt: rx.voidedAt,
    voidReason: rx.voidReason,
    items: items
      .filter((i) => i.prescriptionId === rx.id)
      .map((i) => ({
        drug: i.drug,
        dose: i.dose,
        frequency: i.frequency,
        duration: i.duration,
        instructions: i.instructions,
      })),
  }));
}
