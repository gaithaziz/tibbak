/**
 * The Content-Security-Policy for pages.
 *
 * `script-src` keeps 'unsafe-inline' on purpose: Next's own bootstrap and streamed page data are inline scripts, a nonce
 * would need every page rendered per request (Cache Components can't), and per-page hashes can't be known at build time
 * (verified: a strict script-src leaves every page blank). The protection that remains is everything else: scripts and
 * connections only to our own origin, Turnstile and the file-storage host; no framing; no plugins; forms only to
 * ourselves; no `eval`. The only `dangerouslySetInnerHTML` is the two-step-login QR code, a server-generated SVG of the setup link (no user text); everything else React escapes.
 * Revisit when Next supports hash-based inline script policies.
 */
export function contentSecurityPolicy(opts: { storageOrigin?: string | null; dev?: boolean }): string {
  const storage = opts.storageOrigin ? ` ${opts.storageOrigin}` : "";
  const turnstile = "https://challenges.cloudflare.com";
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' ${turnstile}${opts.dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${storage}`,
    "font-src 'self'",
    `connect-src 'self'${storage} ${turnstile}`,
    `frame-src ${turnstile}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/** The origin (scheme and host) of the file-storage endpoint, or null when storage isn't configured. */
export function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}
