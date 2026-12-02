import { getSessionCookie } from "better-auth/cookies";
import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { contentSecurityPolicy, originOf } from "./lib/csp";
import { PUBLIC_PATH } from "./lib/public-paths";
import { parseHost } from "./lib/host";
import { routing } from "./i18n/routing";

const intl = createMiddleware(routing);

/**
 * 1. On clinic subdomains, send visitors without a session cookie to the login page. This is only a
 *    fast first gate: every page and action still checks the real session and membership
 *    (src/server/session.ts).
 * 2. Locale routing (next-intl).
 */
export default function proxy(request: NextRequest) {
  const target = parseHost(request.headers.get("host"), process.env.APP_BASE_DOMAIN ?? "localhost:3000");
  const { pathname } = request.nextUrl;

  if ((target.kind === "clinic" || target.kind === "admin") && !PUBLIC_PATH.test(pathname)) {
    const hasSession = getSessionCookie(request, { cookiePrefix: "tebbak" });
    if (!hasSession) {
      const prefix = pathname === "/en" || pathname.startsWith("/en/") ? "/en" : "";
      return NextResponse.redirect(new URL(`${prefix}/login`, request.url));
    }
  }

  const response = intl(request);
  response.headers.set(
    "Content-Security-Policy",
    contentSecurityPolicy({
      storageOrigin: originOf(process.env.S3_ENDPOINT),
      dev: process.env.NODE_ENV === "development",
    }),
  );
  return response;
}

export const config = {
  // Everything except API routes, Next internals, the generated icons (/icon, /apple-icon, /icons/…: a signed-out
  // visitor's browser asks for them on the login page) and files with an extension.
  matcher: "/((?!api|_next|_vercel|icons|icon$|apple-icon$|.*\\..*).*)",
};
