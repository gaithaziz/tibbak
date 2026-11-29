/**
 * The manual reminder: text from messages/*.json (variables filled by the caller) and the wa.me link.
 * Pure helpers, tested without a database.
 */

export const REMINDER_TEMPLATE_KEY = "appointment_reminder_24h";

/** `https://wa.me/<digits>?text=<encoded>` — the phone is E.164 (+9627…); wa.me wants digits only. */
export function whatsappLink(phoneE164: string, text: string): string {
  const digits = phoneE164.replace(/\D/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
