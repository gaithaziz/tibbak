/**
 * Pages a signed-out visitor may open on a clinic or the admin subdomain: the sign-in page, the password pages behind an emailed link (`/forgot-password`, `/set-password/<secret>`), the public booking
 * pages (`/book` and the patient's own link under it) and the offline page. Everything else needs a session
 * (src/proxy.ts is only the fast first gate; every page and action still checks the real session).
 */
export const PUBLIC_PATH =
  /^\/(en\/)?(login|forgot-password|set-password\/[A-Za-z0-9_-]+|book(\/.*)?|offline)\/?$/;
