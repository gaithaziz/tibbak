"use server";

import { z } from "zod";
import { runStaff } from "@/server/action";
import { withTenant } from "@/server/db";
import { REMOVABLE, removeEntry, restoreEntry } from "./removal";

const invalid = { ok: false as const, error: "invalid" as const };
const target = { kind: z.enum(REMOVABLE), id: z.uuid() };

/** Removes an entry from a patient's record, with a reason (owner, or the entry's author). */
export async function removeEntryAction(input: unknown) {
  const p = z.object({ ...target, reason: z.string().max(400) }).safeParse(input);
  if (!p.success) return invalid;
  return runStaff("records", (a) => withTenant(a.clinicId, (tx) => removeEntry(tx, a, p.data)));
}

/** Brings a removed entry back (owner). */
export async function restoreEntryAction(input: unknown) {
  const p = z.object(target).safeParse(input);
  if (!p.success) return invalid;
  return runStaff("records", (a) => withTenant(a.clinicId, (tx) => restoreEntry(tx, a, p.data)));
}
