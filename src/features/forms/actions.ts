"use server";

import { z } from "zod";
import { runStaff, type StaffActor } from "@/server/action";
import { withTenant } from "@/server/db";
import { amendEntry, createEntry, saveEntry, signEntry } from "./service";

const run = <T>(fn: (a: StaffActor) => Promise<T>) => runStaff("forms", fn);
const id = z.uuid();
const invalid = { ok: false as const, error: "invalid" as const };

export async function createFormAction(input: unknown) {
  const p = z.object({ patientId: id, templateKey: z.string().min(1).max(60) }).safeParse(input);
  if (!p.success) return invalid;
  return run((a) => withTenant(a.clinicId, (tx) => createEntry(tx, a, p.data.patientId, p.data.templateKey)));
}

export async function saveFormAction(input: unknown) {
  const p = z.object({ id, values: z.record(z.string(), z.unknown()) }).safeParse(input);
  if (!p.success) return invalid;
  return run((a) => withTenant(a.clinicId, (tx) => saveEntry(tx, a, p.data.id, p.data.values)));
}

export async function signFormAction(entryId: unknown) {
  const p = id.safeParse(entryId);
  if (!p.success) return invalid;
  return run((a) => withTenant(a.clinicId, (tx) => signEntry(tx, a, p.data)));
}

export async function amendFormAction(input: unknown) {
  const p = z.object({ id, values: z.record(z.string(), z.unknown()) }).safeParse(input);
  if (!p.success) return invalid;
  return run((a) => withTenant(a.clinicId, (tx) => amendEntry(tx, a, p.data.id, p.data.values)));
}
