import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { audit } from "@/server/audit";
import type { Tx } from "@/server/db";
import { exerciseAssignments, exercises, patients } from "@/server/db/schema";
import { can } from "@/server/permissions/can";
import { ForbiddenError } from "@/server/permissions/errors";
import type { RoleKey } from "@/server/permissions/matrix";
import { dateKeyOf } from "@/lib/tz";

export type Actor = { clinicId: string; userId: string; memberId: string; role: RoleKey };

const base = (a: Actor) => ({ clinicId: a.clinicId, actorUserId: a.userId, actorRole: a.role });
const asMember = (a: Actor) => ({ id: a.memberId, role: a.role });

function assertChart(a: Actor, mode: "read" | "write") {
  if (!can(asMember(a), "chart.view_edit", { mode })) throw new ForbiddenError();
}

export type Dose = {
  sets: number | null;
  reps: number | null;
  holdSeconds: number | null;
  timesPerDay: number | null;
  daysPerWeek: number | null;
};

const inRange = (v: number | null, lo: number, hi: number) =>
  v === null || (Number.isInteger(v) && v >= lo && v <= hi);
function validDose(d: Dose): boolean {
  return (
    inRange(d.sets, 1, 20) &&
    inRange(d.reps, 1, 200) &&
    inRange(d.holdSeconds, 1, 600) &&
    inRange(d.timesPerDay, 1, 10) &&
    inRange(d.daysPerWeek, 1, 7)
  );
}

export type AssignInput = Dose & {
  patientId: string;
  /** An exercise from the library, or a custom one (name and instructions), which is added to the library. */
  exerciseId?: string;
  custom?: { name: string; instructions: string };
  note?: string | null;
};
export type AssignResult = { ok: true; id: string } | { ok: false; error: "not_found" | "invalid" };

export async function assignExercise(
  tx: Tx,
  a: Actor,
  input: AssignInput,
  now = new Date(),
): Promise<AssignResult> {
  assertChart(a, "write");
  if (!validDose(input)) return { ok: false, error: "invalid" };
  const [patient] = await tx
    .select({ id: patients.id })
    .from(patients)
    .where(and(eq(patients.id, input.patientId), isNull(patients.deletedAt)));
  if (!patient) return { ok: false, error: "not_found" };
  let exerciseId: string | null = null;
  let name: string;
  let instructions: string;
  if (input.exerciseId) {
    const [ex] = await tx
      .select()
      .from(exercises)
      .where(and(eq(exercises.id, input.exerciseId), eq(exercises.active, true)));
    if (!ex) return { ok: false, error: "not_found" };
    exerciseId = ex.id;
    name = ex.nameAr;
    instructions = ex.instructions;
  } else if (input.custom) {
    name = input.custom.name.trim();
    instructions = input.custom.instructions.trim();
    if (!name || name.length > 120 || !instructions || instructions.length > 1000)
      return { ok: false, error: "invalid" };
    const [row] = await tx
      .insert(exercises)
      .values({ clinicId: a.clinicId, nameAr: name, instructions, createdBy: a.memberId })
      .returning({ id: exercises.id });
    exerciseId = row.id;
  } else return { ok: false, error: "invalid" };
  const note = input.note?.trim() || null;
  if (note && note.length > 300) return { ok: false, error: "invalid" };
  const [row] = await tx
    .insert(exerciseAssignments)
    .values({
      clinicId: a.clinicId,
      patientId: patient.id,
      exerciseId,
      name,
      instructions,
      sets: input.sets,
      reps: input.reps,
      holdSeconds: input.holdSeconds,
      timesPerDay: input.timesPerDay,
      daysPerWeek: input.daysPerWeek,
      note,
      startedOn: dateKeyOf(now),
      createdBy: a.memberId,
    })
    .returning({ id: exerciseAssignments.id });
  await audit(tx, {
    ...base(a),
    action: "exercise.assign",
    entity: "exercise_assignment",
    entityId: row.id,
    patientId: patient.id,
  });
  return { ok: true, id: row.id };
}

/** Stops an exercise (kept in the history). Stopping twice is harmless. */
export async function stopExercise(
  tx: Tx,
  a: Actor,
  assignmentId: string,
  now = new Date(),
): Promise<{ ok: boolean }> {
  assertChart(a, "write");
  const [row] = await tx
    .select()
    .from(exerciseAssignments)
    .where(and(eq(exerciseAssignments.id, assignmentId), isNull(exerciseAssignments.deletedAt)));
  if (!row) return { ok: false };
  if (!row.stoppedOn) {
    await tx
      .update(exerciseAssignments)
      .set({ stoppedOn: dateKeyOf(now) })
      .where(eq(exerciseAssignments.id, assignmentId));
    await audit(tx, {
      ...base(a),
      action: "exercise.stop",
      entity: "exercise_assignment",
      entityId: assignmentId,
      patientId: row.patientId,
    });
  }
  return { ok: true };
}

export async function listLibrary(tx: Tx, a: Actor) {
  assertChart(a, "read");
  return tx
    .select({ id: exercises.id, name: exercises.nameAr })
    .from(exercises)
    .where(eq(exercises.active, true))
    .orderBy(asc(exercises.nameAr));
}

export type AssignmentView = Dose & {
  id: string;
  name: string;
  instructions: string;
  note: string | null;
  startedOn: string;
  stoppedOn: string | null;
};

export async function listAssignments(tx: Tx, a: Actor, patientId: string): Promise<AssignmentView[]> {
  assertChart(a, "read");
  const rows = await tx
    .select()
    .from(exerciseAssignments)
    .where(and(eq(exerciseAssignments.patientId, patientId), isNull(exerciseAssignments.deletedAt)))
    .orderBy(desc(exerciseAssignments.startedOn), asc(exerciseAssignments.createdAt));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    instructions: r.instructions,
    note: r.note,
    startedOn: r.startedOn,
    stoppedOn: r.stoppedOn,
    sets: r.sets,
    reps: r.reps,
    holdSeconds: r.holdSeconds,
    timesPerDay: r.timesPerDay,
    daysPerWeek: r.daysPerWeek,
  }));
}

/** Records that the programme was sent to the patient and returns the text to send; the link itself is built by the caller. */
export async function shareProgramme(
  tx: Tx,
  a: Actor,
  patientId: string,
): Promise<{ ok: true; phone: string; active: AssignmentView[] } | { ok: false }> {
  assertChart(a, "read");
  const [p] = await tx.select({ phone: patients.phone }).from(patients).where(eq(patients.id, patientId));
  if (!p) return { ok: false };
  const active = (await listAssignments(tx, a, patientId)).filter((x) => !x.stoppedOn);
  await audit(tx, {
    ...base(a),
    action: "exercise.share",
    entity: "patient",
    entityId: patientId,
    patientId,
  });
  return { ok: true, phone: p.phone, active };
}
