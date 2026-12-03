/**
 * A clinic's own WhatsApp reminder text (Pro, docs/PLANS-PRO-ADMIN-PLAN.md phase 4). Stored in
 * `clinics.settings.reminderText`; the default text from messages/*.json applies when it's empty or the plan doesn't
 * include it. Pure helpers, tested without a database.
 */

export const REMINDER_PLACEHOLDERS = ["patient", "clinic", "date", "time", "doctor"] as const;
export type ReminderVars = Record<(typeof REMINDER_PLACEHOLDERS)[number], string>;
export const REMINDER_MAX = 600;

export type ReminderTextError =
  "empty" | "too_long" | "unknown_placeholder" | "missing_date_time" | "has_link";

export function validateReminderText(text: string): { ok: true } | { ok: false; error: ReminderTextError } {
  const t = text.trim();
  if (!t) return { ok: false, error: "empty" };
  if (t.length > REMINDER_MAX) return { ok: false, error: "too_long" };
  const used = [...t.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]);
  if (used.some((v) => !(REMINDER_PLACEHOLDERS as readonly string[]).includes(v)))
    return { ok: false, error: "unknown_placeholder" };
  if (!used.includes("date") || !used.includes("time")) return { ok: false, error: "missing_date_time" };
  // No links: a reminder that sends patients somewhere is how phishing looks; the clinic's number is the reply path.
  if (/https?:\/\/|www\.|\b[\w-]+\.(com|net|org|jo|io|me|link)\b/i.test(t))
    return { ok: false, error: "has_link" };
  return { ok: true };
}

/** Fills `{patient}`, `{clinic}`, `{date}`, `{time}` and `{doctor}`; anything else is left as typed. */
export function renderReminder(text: string, vars: ReminderVars): string {
  return text.replace(/\{(\w+)\}/g, (whole, key: string) =>
    key in vars ? vars[key as keyof ReminderVars] : whole,
  );
}

/** The clinic's saved text, if any (validated again on read: old or hand-edited settings never reach a patient). */
export function savedReminderText(settings: unknown): string | null {
  const text = (settings as { reminderText?: unknown } | null)?.reminderText;
  return typeof text === "string" && validateReminderText(text).ok ? text.trim() : null;
}
