import { and, asc, eq, isNull } from "drizzle-orm";
import { assertClinical, livePatient, type Actor } from "@/features/clinical/service";
import { fieldsOf, type FormTemplate, type FormValues } from "@/features/forms/template";
import { audit } from "@/server/audit";
import type { Tx } from "@/server/db";
import { trackedMeasurements } from "@/server/db/schema";
import { dateKeyOf } from "@/lib/tz";
import { getMeasurement } from "./catalog";

const base = (a: Actor) => ({ clinicId: a.clinicId, actorUserId: a.userId, actorRole: a.role });

/** Copies the values of a signed form's measured fields into the patient's series (one reading per field). */
export async function recordFromForm(
  tx: Tx,
  a: Actor,
  entry: { id: string; patientId: string },
  template: FormTemplate,
  values: FormValues,
  measuredOn: string,
): Promise<number> {
  const rows = fieldsOf(template)
    .filter((f) => f.measurement && typeof values[f.key] === "number")
    .map((f) => ({ f, def: getMeasurement(f.measurement!) }))
    .filter((x): x is { f: (typeof x)["f"]; def: NonNullable<(typeof x)["def"]> } => x.def !== null)
    .map(({ f, def }) => ({
      clinicId: a.clinicId,
      patientId: entry.patientId,
      key: def.key,
      value: values[f.key] as number,
      unit: def.unit,
      measuredOn,
      sourceEntryId: entry.id,
      createdBy: a.memberId,
    }));
  if (rows.length) await tx.insert(trackedMeasurements).values(rows);
  return rows.length;
}

export type AddResult =
  { ok: true } | { ok: false; error: "not_found" | "unknown_key" | "out_of_range" | "bad_date" };

/** A reading entered by hand (for example a weight taken at the desk). */
export async function addMeasurement(
  tx: Tx,
  a: Actor,
  input: { patientId: string; key: string; value: number; measuredOn?: string },
  now = new Date(),
): Promise<AddResult> {
  await assertClinical(tx, a, input.patientId, "write");
  if (!(await livePatient(tx, input.patientId))) return { ok: false, error: "not_found" };
  const def = getMeasurement(input.key);
  if (!def) return { ok: false, error: "unknown_key" };
  if (!Number.isFinite(input.value) || input.value < def.min || input.value > def.max)
    return { ok: false, error: "out_of_range" };
  const today = dateKeyOf(now);
  const day = input.measuredOn ?? today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today) return { ok: false, error: "bad_date" };
  const [row] = await tx
    .insert(trackedMeasurements)
    .values({
      clinicId: a.clinicId,
      patientId: input.patientId,
      key: def.key,
      value: input.value,
      unit: def.unit,
      measuredOn: day,
      createdBy: a.memberId,
    })
    .returning({ id: trackedMeasurements.id });
  await audit(tx, {
    ...base(a),
    action: "clinical.measurement.add",
    entity: "tracked_measurement",
    entityId: row.id,
    patientId: input.patientId,
  });
  return { ok: true };
}

export type Point = { date: string; value: number };

/** The patient's readings per key, oldest first. Only the keys the clinic's pack tracks, plus any that have data. */
export async function listSeries(tx: Tx, a: Actor, patientId: string): Promise<Record<string, Point[]>> {
  await assertClinical(tx, a, patientId, "read");
  const rows = await tx
    .select({
      key: trackedMeasurements.key,
      value: trackedMeasurements.value,
      date: trackedMeasurements.measuredOn,
    })
    .from(trackedMeasurements)
    .where(and(eq(trackedMeasurements.patientId, patientId), isNull(trackedMeasurements.deletedAt)))
    .orderBy(asc(trackedMeasurements.measuredOn), asc(trackedMeasurements.createdAt));
  const out: Record<string, Point[]> = {};
  for (const r of rows) (out[r.key] ??= []).push({ date: r.date, value: r.value });
  return out;
}

/** The first and latest reading of one key, for the patient panel. The caller has already checked clinical access. */
export async function readingTrend(
  tx: Tx,
  patientId: string,
  key: string,
): Promise<{ first: Point; last: Point; count: number } | null> {
  const rows = await tx
    .select({ value: trackedMeasurements.value, date: trackedMeasurements.measuredOn })
    .from(trackedMeasurements)
    .where(
      and(
        eq(trackedMeasurements.patientId, patientId),
        eq(trackedMeasurements.key, key),
        isNull(trackedMeasurements.deletedAt),
      ),
    )
    .orderBy(asc(trackedMeasurements.measuredOn), asc(trackedMeasurements.createdAt));
  if (rows.length === 0) return null;
  return { first: rows[0], last: rows[rows.length - 1], count: rows.length };
}
