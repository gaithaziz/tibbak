import { getEnv } from "@/server/env";

/**
 * The only way the app sends email (docs/ARCHITECTURE.md › Email). With RESEND_API_KEY set it sends through Resend's
 * HTTP API (no SDK). Without it, outside production, the message is printed to the server console so the flow can be
 * tried locally. In production without a key nothing is sent and `sendEmail` throws, so a missing setup is never silent.
 * Emails never carry patient data: only a clinic name, a person's own name and a link.
 */
export type Email = { to: string; subject: string; text: string };

/** Whether an email can really be delivered or shown (a key is set, or we are not in production). */
export function emailAvailable(): boolean {
  const env = getEnv();
  return Boolean(env.RESEND_API_KEY) || env.NODE_ENV !== "production";
}

export async function sendEmail(message: Email): Promise<void> {
  const env = getEnv();
  if (!env.RESEND_API_KEY) {
    if (env.NODE_ENV === "production") throw new Error("email is not configured");
    console.log(`[email, development only] to ${message.to}\nsubject: ${message.subject}\n${message.text}\n`);
    return;
  }
  const from = env.EMAIL_FROM ?? `TebbDesk <no-reply@${env.APP_BASE_DOMAIN.replace(/:\d+$/, "")}>`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [message.to], subject: message.subject, text: message.text }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`the email provider refused the message (${res.status})`);
}
