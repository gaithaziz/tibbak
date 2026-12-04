import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { assertClinical, livePatient, todaysVisit, type Actor } from "@/features/clinical/service";
import { recordFromForm } from "@/features/measurements/service";
import { getPack } from "@/features/packs";
import { audit } from "@/server/audit";
import type { Tx } from "@/server/db";
import { clinics, formEntries, members, users, visits } from "@/server/db/schema";
import { getTemplate } from "./templates";
import { validateValues, type FormIssue, type FormValues } from "./template";

const base = (a: Actor) => ({ clinicId: a.clinicId, actorUserId: a.userId, actorRole: a.role });

export type FormResult =
  | { ok: true; id: string }
  | {
      ok: false;
      error:
        "not_found" | "unknown_template" | "signed" | "not_signed" | "not_author" | "invalid" | "incomplete";
      issues?: FormIssue[];
    };

/** The templates this clinic's pack offers. */
export async function availableTemplates(tx: Tx, clinicId: string) {
  const [c] = await tx.select({ pack: clinics.specialtyPack }).from(clinics).where(eq(clinics.id, clinicId));
  return getPack(c?.pack)
    .forms.map((k) => getTemplate(k))
    .filter((t): t is NonNullable<typeof t> => t !== null);
}

async function visitDate(tx: Tx, visitId: string): Promise<string> {
  const [v] = await tx.select({ date: visits.date }).from(visits).where(eq(visits.id, visitId));
  return v.date;
}

async function load(tx: Tx, id: string) {
  const [e] = await tx
    .select()
    .from(formEntries)
    .where(and(eq(formEntries.id, id), isNull(formEntries.deletedAt)));
  return e ?? null;
}

/** Starts an empty draft of a template on today's visit (created on first use). */
export async function createEntry(
  tx: Tx,
  a: Actor,
  patientId: string,
  templateKey: string,
  now = new Date(),
): Promise<FormResult> {
  await assertClinical(tx, a, patientId, "write");
  if (!(await livePatient(tx, patientId))) return { ok: false, error: "not_found" };
  const template = (await availableTemplates(tx, a.clinicId)).find((t) => t.key === templateKey);
  if (!template) return { ok: false, error: "unknown_template" };
  const visitId = await todaysVisit(tx, a, patientId, now);
  const [row] = await tx
    .insert(formEntries)
    .values({
      clinicId: a.clinicId,
      visitId,
      patientId,
      authorId: a.memberId,
      templateKey,
      templateVersion: template.version,
    })
    .returning({ id: formEntries.id });
  await audit(tx, {
    ...base(a),
    action: "clinical.form.create",
    entity: "form_entry",
    entityId: row.id,
    patientId,
  });
  return { ok: true, id: row.id };
}

/** Saves a draft (partial values are fine). Only the author, and only until it is signed. */
export async function saveEntry(tx: Tx, a: Actor, id: string, raw: unknown): Promise<FormResult> {
  const e = await load(tx, id);
  if (!e) return { ok: false, error: "not_found" };
  await assertClinical(tx, a, e.patientId, "write");
  if (e.authorId !== a.memberId) return { ok: false, error: "not_author" };
  if (e.signedAt) return { ok: false, error: "signed" };
  const template = getTemplate(e.templateKey);
  if (!template) return { ok: false, error: "unknown_template" };
  const res = validateValues(template, raw);
  if (!res.ok) return { ok: false, error: "invalid", issues: res.issues };
  await tx.update(formEntries).set({ values: res.values }).where(eq(formEntries.id, id));
  await audit(tx, {
    ...base(a),
    action: "clinical.form.update",
    entity: "form_entry",
    entityId: id,
    patientId: e.patientId,
  });
  return { ok: true, id };
}

/** Signing needs every required field and locks the form (the database refuses later edits too). */
export async function signEntry(tx: Tx, a: Actor, id: string, now = new Date()): Promise<FormResult> {
  const e = await load(tx, id);
  if (!e) return { ok: false, error: "not_found" };
  await assertClinical(tx, a, e.patientId, "write");
  if (e.authorId !== a.memberId) return { ok: false, error: "not_author" };
  if (e.signedAt) return { ok: false, error: "signed" };
  const template = getTemplate(e.templateKey);
  if (!template) return { ok: false, error: "unknown_template" };
  const res = validateValues(template, e.values, { requireComplete: true });
  if (!res.ok) return { ok: false, error: "incomplete", issues: res.issues };
  await tx.update(formEntries).set({ signedAt: now }).where(eq(formEntries.id, id));
  await recordFromForm(tx, a, e, template, res.values, await visitDate(tx, e.visitId));
  await audit(tx, {
    ...base(a),
    action: "clinical.form.sign",
    entity: "form_entry",
    entityId: id,
    patientId: e.patientId,
  });
  return { ok: true, id };
}

/** A correction to a signed form: a new, already signed row with the corrected values that points at the original. */
export async function amendEntry(
  tx: Tx,
  a: Actor,
  id: string,
  raw: unknown,
  now = new Date(),
): Promise<FormResult> {
  const e = await load(tx, id);
  if (!e) return { ok: false, error: "not_found" };
  await assertClinical(tx, a, e.patientId, "write");
  if (!e.signedAt) return { ok: false, error: "not_signed" };
  const template = getTemplate(e.templateKey);
  if (!template) return { ok: false, error: "unknown_template" };
  const res = validateValues(template, raw, { requireComplete: true });
  if (!res.ok) return { ok: false, error: "incomplete", issues: res.issues };
  const [row] = await tx
    .insert(formEntries)
    .values({
      clinicId: a.clinicId,
      visitId: e.visitId,
      patientId: e.patientId,
      authorId: a.memberId,
      templateKey: e.templateKey,
      templateVersion: e.templateVersion,
      values: res.values,
      amendsEntryId: e.id,
      signedAt: now,
    })
    .returning({ id: formEntries.id });
  await recordFromForm(
    tx,
    a,
    { id: row.id, patientId: e.patientId },
    template,
    res.values,
    await visitDate(tx, e.visitId),
  );
  await audit(tx, {
    ...base(a),
    action: "clinical.form.amend",
    entity: "form_entry",
    entityId: row.id,
    patientId: e.patientId,
  });
  return { ok: true, id: row.id };
}

export type EntryRow = {
  id: string;
  templateKey: string;
  values: FormValues;
  visitDate: string;
  authorId: string;
  authorName: string;
  signedAt: Date | null;
  amendsEntryId: string | null;
  createdAt: Date;
};

export async function listEntries(tx: Tx, a: Actor, patientId: string): Promise<EntryRow[]> {
  await assertClinical(tx, a, patientId, "read");
  return tx
    .select({
      id: formEntries.id,
      templateKey: formEntries.templateKey,
      values: formEntries.values,
      visitDate: visits.date,
      authorId: formEntries.authorId,
      authorName: users.name,
      signedAt: formEntries.signedAt,
      amendsEntryId: formEntries.amendsEntryId,
      createdAt: formEntries.createdAt,
    })
    .from(formEntries)
    .innerJoin(visits, eq(visits.id, formEntries.visitId))
    .innerJoin(members, eq(members.id, formEntries.authorId))
    .innerJoin(users, eq(users.id, members.userId))
    .where(and(eq(formEntries.patientId, patientId), isNull(formEntries.deletedAt)))
    .orderBy(desc(visits.date), asc(formEntries.createdAt));
}
