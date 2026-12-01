import { isIP } from "node:net";

/** Header our own code sets for the sign-in library, after removing whatever the client sent (src/features/auth/guard.ts). */
export const CLIENT_IP_HEADER = "x-tebbak-client-ip";

/**
 * The visitor's address, read from `X-Forwarded-For` counted from the RIGHT. Every proxy in front of us appends the
 * address it saw, so the entries on the right come from our own infrastructure and the ones on the left can be
 * forged by the visitor. `hops` is how many proxies of ours sit in front of the app (Render alone: 1; Cloudflare
 * proxying in front of Render: 2). Nothing else is trusted: not `cf-connecting-ip`, not `x-real-ip`.
 * Returns "unknown" when there is no usable entry (direct local request, or fewer entries than expected).
 */
export function clientIpFrom(headers: Headers, hops: number): string {
  if (!Number.isInteger(hops) || hops < 1) return "unknown";
  const parts = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const candidate = parts[parts.length - hops];
  return candidate && isIP(candidate) ? candidate : "unknown";
}
