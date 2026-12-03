"use server";

import { z } from "zod";
import { runStaff } from "@/server/action";
import { withTenant } from "@/server/db";
import { markSentManual, saveReminderText } from "./service";

/** Staff opened the wa.me link: record the reminder as sent (manual). */
export async function markSentManualAction(id: unknown) {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  return runStaff("reminders", (a) => withTenant(a.clinicId, (tx) => markSentManual(tx, a, parsed.data)));
}

/** Saves the clinic's own reminder text (Pro, owner); an empty text goes back to the default. */
export async function saveReminderTextAction(text: unknown) {
  const parsed = z.string().max(2000).safeParse(text);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  return runStaff("reminders", (a) => withTenant(a.clinicId, (tx) => saveReminderText(tx, a, parsed.data)));
}
