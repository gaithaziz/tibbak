import { hits, allow, clientIp, rateKey } from "@/features/booking/rate-limit";
import { CLIENT_IP_HEADER } from "@/lib/client-ip";
import { db } from "@/server/db";

/** Wrong passwords allowed per account in the window, whatever address they come from. */
export const ACCOUNT_FAILURES = 10;
export const ACCOUNT_WINDOW_S = 15 * 60;

const SIGN_IN = /\/sign-in\/email\/?$/;

type Handler = (request: Request) => Promise<Response> | Response;

/**
 * Wraps the sign-in library's HTTP handler with the two things its own limiter can't give us:
 * 1. The visitor's address comes from OUR rule (`clientIpFrom`), written to an internal header after the client's own
 *    copy is removed, and the library is told to read only that header. A forged X-Forwarded-For or
 *    cf-connecting-ip therefore can't hand an attacker a fresh limit on every request.
 * 2. A per-account limit that ignores the address: after `ACCOUNT_FAILURES` wrong passwords for one email in 15
 *    minutes, sign-in for that email is refused until the window passes, so guessing can't be spread over many
 *    addresses. (Someone can use this to briefly lock a known email out; that is the accepted cost of the limit.)
 * Only failures count, so busy reception computers signing in many times are never locked out.
 */
export async function guardAuth(request: Request, handler: Handler): Promise<Response> {
  const headers = new Headers(request.headers);
  headers.delete(CLIENT_IP_HEADER);
  const ip = clientIp(request.headers);
  if (ip !== "unknown") headers.set(CLIENT_IP_HEADER, ip);

  const isSignIn = request.method === "POST" && SIGN_IN.test(new URL(request.url).pathname);
  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  // Read the body once as text and rebuild the request from plain parts. Passing the incoming request object to
  // `new Request(request, …)` or cloning it throws "Cannot read private member #state" when Next hands us its own
  // request subclass on newer Node versions (CI runs Node 24), which broke every sign-in.
  const text = hasBody ? await request.text() : undefined;
  let accountKey: string | null = null;
  if (isSignIn) {
    let body: { email?: unknown } | null = null;
    try {
      body = text ? (JSON.parse(text) as { email?: unknown } | null) : null;
    } catch {
      body = null;
    }
    if (typeof body?.email === "string" && body.email.length <= 320) {
      accountKey = rateKey("auth:acct", body.email.trim().toLowerCase());
      if ((await hits(db(), accountKey, ACCOUNT_WINDOW_S)) >= ACCOUNT_FAILURES) {
        return Response.json({ message: "Too many attempts. Try again later." }, { status: 429 });
      }
    }
  }

  const response = await handler(new Request(request.url, { method: request.method, headers, body: text }));
  if (accountKey && response.status >= 400 && response.status !== 429) {
    await allow(db(), accountKey, ACCOUNT_FAILURES, ACCOUNT_WINDOW_S);
  }
  return response;
}
