import { getEnv } from "@/server/env";

export type TurnstileMode = "required" | "skip" | "closed";

/**
 * Both Turnstile keys set → the check is required. Neither set → skipped in development and tests, but the booking
 * page stays closed in production (never silently open to bots).
 */
export function turnstileMode(env = getEnv()): TurnstileMode {
  if (env.TURNSTILE_SECRET && env.TURNSTILE_SITE_KEY) return "required";
  return env.NODE_ENV === "production" ? "closed" : "skip";
}

/** Asks Cloudflare whether the widget's token is valid. Network or parse failures count as "no". */
export async function verifyTurnstile(token: string | null | undefined, ip: string): Promise<boolean> {
  const mode = turnstileMode();
  if (mode === "skip") return true;
  if (mode === "closed" || !token) return false;
  try {
    const body = new URLSearchParams({ secret: getEnv().TURNSTILE_SECRET!, response: token });
    if (ip !== "unknown") body.set("remoteip", ip);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
      signal: AbortSignal.timeout(5000),
    });
    const json = (await res.json()) as { success?: boolean };
    return json.success === true;
  } catch {
    return false;
  }
}
