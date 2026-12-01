# Security audit, 2026-12-01

Scope: `main` at `9c5ccdb` (PR #1 merged), read from the repository, plus checks against the local development database and dev server. **Report only: no code was changed.** Nothing was probed online, and no staging or production system was touched.

**How this audit was run, and its limits.** One reviewer, source-first, following the `security-audit` skill's evidence rules (a finding needs a named boundary, a file and a result). It was a lean, single-agent pass and not the skill's multi-agent six-phase run, so it is **partial coverage**: it does not claim to have exhausted the code. Not covered in depth: every individual query in every service, the WhatsApp reminder job internals, the PWA service worker, and anything that exists only in Render, Neon, R2, Cloudflare or GitHub settings (marked "needs checking online" below).

## Summary

No critical or high findings. The foundations are strong: tenant isolation is enforced in the database, permissions are checked on the server, and the usual injection and upload risks are handled. The one finding I reproduced is a **bypass of the rate limits** (F1); it should be fixed before real clinics sign in. Several deploy-time gaps (F2, F3, F5) are cheap to close.

| # | Severity | Finding | Status |
|---|---|---|---|
| F1 | **Medium** | Rate limits can be bypassed by sending a fake client-IP header | Reproduced locally; online exposure needs checking |
| F2 | **Medium** | The app sends no HSTS header, and the runbook's DNS setup means Cloudflare won't either | Needs checking online; fix is one header |
| F3 | **Medium** (hardening) | The database owner's password is in the web service's runtime environment | Confirmed in `render.yaml` |
| F4 | Low | The app's database role may change billing and lifecycle columns of `clinics` | Confirmed; no code path abuses it today |
| F5 | Low | Demo seed has no "local only" guard and a published admin password; no way to create the first real platform admin | Confirmed |
| F6 | Low | Changing the one-time password keeps other sessions alive | Confirmed |
| F7 | Low | Public booking attaches to an existing patient by phone number | Confirmed, by design; limited effect |
| F8 | Low | CI workflow has no `permissions:` block; actions pinned by tag; production approval unverified | Confirmed / needs checking on GitHub |
| F9 | Info | Every clinic's `settings` JSON is readable by any app query | Keep secrets out of it |
| F10 | Info | Uploads are trusted by declared type; docs say "no `dangerouslySetInnerHTML`" but one exists (safe) | Confirmed |
| F11 | Info | Error monitoring is not wired (no Sentry code) | Confirmed |
| F12 | Info | `script-src` keeps `'unsafe-inline'` | Documented decision |

## Fix status (branch `fix/security-audit`)

| # | Status |
|---|---|
| F1 | **Fixed in code** and tested: client address from the right of `X-Forwarded-For` (`CLIENT_IP_HOPS`), sign-in library fed our address only, per-account limit. Re-run locally: 13 sign-ins with rotating forged headers now stop at the 11th (429); forged left entries no longer give a fresh limit. **Online check still needed** (runbook › Security checks, item 1). |
| F2 | **Fixed in code** (header in production builds). Online check: runbook item 2. |
| F3 | **Fixed**: migrations moved to the CI deploy job; the migrator URL is removed from `render.yaml`, the env schema and the image. Needs the two GitHub secrets. |
| F4 | **Fixed**: migration `0045_clinics_column_grants.sql` + isolation test. |
| F5 | **Fixed**: seed refuses non-local databases and takes `DEMO_PASSWORD`; `pnpm db:create-admin` added and run against the local database (creating, refusing a duplicate, refusing a short password). |
| F6 | **Fixed**: other sessions are signed out; wrong-password guesses limited per user. |
| F7 | **Fixed**: the approval screen shows the name typed when it differs from the matched patient's file (`appointments.booked_name`, migration 0046). |
| F8 | **Fixed in code**: `permissions: contents: read` and every action pinned to a commit hash. The GitHub environment check remains (runbook item 6). |
| F9 | **Fixed ahead of Phase 2**: `whatsapp_connections` (migration 0047) with its own row-level security and an AES-256-GCM helper (`src/server/secrets.ts`); never exported. |
| F10 | **Fixed**: the comment in `src/lib/csp.ts` is corrected. |
| F11 | **Fixed in code**: `@sentry/node`, off without `SENTRY_DSN`, scrubbed to error type and stack (`src/server/monitoring.ts`). Needs the Sentry account and DSN to receive anything. |
| F12 | Unchanged (documented decision). |

## Findings

### F1 · Medium · Rate limits trust a client-supplied IP header

- **Where:** `src/features/booking/rate-limit.ts` (`clientIp`) and `src/server/auth.ts` (`ipAddressHeaders: ["cf-connecting-ip", "x-forwarded-for"]`).
- **Boundary and result:** an anonymous visitor controls these headers. The app trusts them as the visitor's identity, so a visitor who changes the header on each request gets a fresh limit each time.
- **Reproduced locally (dev server):** 8 wrong sign-ins from one address were refused from the 6th on (`401 401 401 401 401 429 429 429`). The same 10 attempts with a different `X-Forwarded-For` each time all returned `401`, none `429`. Sign-in is limited to 5 a minute by design.
- **Consequence:** an attacker can guess passwords without limit against accounts that have no two-step login (receptionists, doctors, accountants; only owners are forced onto it). The same bypass applies to the booking limit (10 per IP per hour), the manage-link limit and the slots limit. The per-phone booking limit and Turnstile still apply.
- **Needs checking online:** how Render and Cloudflare rewrite these headers. If the service is reachable directly (the runbook says the root domain is DNS-only, not proxied by Cloudflare), the header may arrive attacker-controlled.
- **Fix:** (a) add a second limit per account (the email being tried) that ignores the IP, for sign-in and the two-step code; (b) trust only the header your real proxy sets, once you confirm which one Render sets and that it cannot be forged. Add a regression test for both.

### F2 · Medium · No HSTS from the app

- **Where:** `next.config.ts` headers; `docs/ARCHITECTURE.md` says "HSTS comes from Cloudflare".
- **Result:** no `Strict-Transport-Security` header is set in the code, and `docs/RUNBOOK.md` step 1 puts the domain on DNS-only (grey cloud), where Cloudflare doesn't touch the response. Browsers may then be tricked into plain HTTP on first visit.
- **Needs checking online:** whether Render adds it (don't assume).
- **Fix:** send `Strict-Transport-Security: max-age=31536000; includeSubDomains` from the app in production. One line in `next.config.ts` plus a test.

### F3 · Medium (hardening) · Owner database credentials in the runtime environment

- **Where:** `render.yaml` lines 20 and 45 (`DATABASE_URL_MIGRATOR`). Nothing under `src/` reads it (only `src/server/env.ts` declares it).
- **Result:** the running web process carries the credential of the role that owns every table and is not bound by row-level security or the "no delete" rules. A bug that exposes the environment, or code execution in the app, would then hand over everything instead of a restricted role.
- **Fix:** run migrations from the GitHub Actions deploy job (secret in GitHub) instead of Render's pre-deploy step, or use a separate Render service or job for migrations, so the web service never has the secret. Remove it from `envSchema` or keep it optional and unused.

### F4 · Low · Over-wide column grant on `clinics`

- **Where:** the `app_user` role holds `UPDATE` on `plan`, `status`, `paid_until`, `trial_ends_at`, `storage_limit_gb`, `extra_practitioners`, `slug` (checked in the local database).
- **Result:** only the platform should change these. Today every tenant-side `UPDATE clinics` in the code sets only identity, logo, pack and booking settings, so nothing abuses it. But a future bug that passed those fields through would let an owner extend their own subscription.
- **Fix:** a custom migration that revokes `UPDATE` on those columns from `app_user` (keep `name_*`, `brand_color`, `logo_key`, `settings`, `specialty_pack`). Check the lifecycle job runs as `platform_admin` (it does, per `src/features/admin/service.ts`).

### F5 · Low · Demo seed and the first platform admin

- **Where:** `scripts/seed.ts` (no check that the database is local; it creates `admin@tebbak.test` as platform admin with a password published in the repo) and `docs/RUNBOOK.md` step 7.
- **Result:** (1) running the seed against a real database by mistake creates a platform admin with a known password; `scripts/reset-demo.ts` already refuses non-local databases, the seed does not. (2) Step 7 says "seed-free path in the admin docs", but **no such path or doc exists**: there is no script to create the first real super-admin. That blocks deploying.
- **Fix:** make the seed refuse non-local hosts like `reset-demo` does; add a small script (`scripts/create-platform-admin.ts`) that takes the email and a password from the environment or a prompt, never from the repo. On staging, set a different demo password.

### F6 · Low · One-time password change keeps other sessions

- **Where:** `src/features/auth/password-actions.ts` (`revokeOtherSessions: false`).
- **Result:** if someone saw or used the one-time password before its owner changed it, their session survives the change (up to 12 hours). The action also calls Better Auth directly, which skips its HTTP rate limiter (a valid session is still required).
- **Fix:** `revokeOtherSessions: true`; add a limit keyed by user.

### F7 · Low · Public booking attaches to an existing patient

- **Where:** `src/features/booking/service.ts` (`createOnlineBooking`, match on `patients.phone`).
- **Result:** anyone who knows a patient's phone number can create a pending appointment on that patient's record; nothing is disclosed to them and the typed name is not applied, but reception may be confused, and the two-future-bookings cap lets a third party block that number from booking online. Approval is on by default, which limits it.
- **Fix (optional):** show the reception the booker's typed name beside the matched patient on the approval screen so a mismatch is obvious.

### F8 · Low · CI hardening

- **Where:** `.github/workflows/ci.yml`: no `permissions:` block (so the token gets the repository default, possibly write); actions pinned to tags (`@v4`), not commit hashes.
- **Needs checking on GitHub:** that the `production` environment really has a required reviewer (on a private personal repository this may need a paid plan) and that default workflow permissions are read-only. If the reviewer can't be enforced, the production deploy button has no gate.
- **Fix:** add `permissions: contents: read` at the top; consider pinning to hashes.

### F9 · Info · `clinics` rows are readable by every app query

`clinics_read` is `USING (true)` (needed to find a clinic from its host name). Any app query can read every clinic's name, status and `settings` JSON. Fine today. Before WhatsApp tokens arrive (Phase 2), store them in their own table with row-level security, not in `settings`.

### F10 · Info · Uploads and documentation

Patient files are accepted by the type the browser declares (JPEG, PNG, WebP, PDF), within size limits and the plan's storage quota, through short-lived signed URLs with the type and length bound; they are not scanned for malware and the bytes aren't sniffed (the logo upload does sniff). Served from the storage domain as the declared type, so a file can't run as a page on the app's origin. Separately, `src/lib/csp.ts` and the plan say the code has no `dangerouslySetInnerHTML`; `src/features/auth/two-factor-setup.tsx:127` uses it for the QR code (a server-generated SVG of the setup link, safe). Correct the comment.

### F11 · Info · No error monitoring

`render.yaml` and the runbook list `SENTRY_DSN`, but no Sentry package or code exists; errors only reach the server console (type name only, no patient data, which is good). Wire it before real use so failures are seen.

### F12 · Info · `script-src 'unsafe-inline'`

A documented decision (Cache Components can't use nonces; a strict policy was tried and blanked the pages). Everything else in the CSP is strict. Compensating: no HTML injection sinks found, React escapes output, the owner-supplied map link must be `https://` and the colour a hex value. Revisit when Next supports hashes.

## Checked and found sound

- **Tenant isolation:** all 34 tables with `clinic_id` have row-level security on and a policy (database query). `app_user` is not a superuser and cannot bypass it; no clinic id means no rows. Every new table has an isolation test (`rls.test.ts`).
- **No deletes of medical or financial data:** `app_user` has no `DELETE` on patients, notes, visits, invoices, payments, prescriptions, chart entries or audit log; the audit log and chart/prescription tables are insert-only.
- **Permissions:** each of the 24 server-action files starts with a session or membership guard (`runStaff`, the admin guard, or a direct session check for the language and password actions); the services assert permissions (owner-only settings, team, logo, services, hours all call `can(...)`). The finance CSV route checks the session and role. Support (platform) access is read-only and cannot export.
- **Sign-in:** self sign-up is disabled; owners cannot do anything without two-step login (enforced in `getStaffContext`); sessions last 12 hours; cookies stay on the clinic's own subdomain; the admin console needs a platform-admin row and two-step login.
- **Public booking:** Turnstile (closed in production without keys), origin check, per-IP and per-phone limits (see F1), 24-byte random manage links stored only as a hash, `noindex`, and a `same-origin` referrer policy so the link doesn't leak to the map site.
- **Input and output:** zod at the boundaries; Drizzle for queries (the only `sql.raw` uses fixed table names); CSV exports are formula-safe; WhatsApp links are URL-encoded; map link `https` only.
- **Image and container:** the image runs as a non-root user; `.dockerignore` excludes env files; no secrets or key files found in the tracked files or in the history's file names; `.env*` is ignored.
- **Dependencies:** `pnpm audit` shows one moderate advisory in `esbuild`, reached only through `drizzle-kit` (a development tool, not in the image).

## What I did not verify

Everything that lives outside the repository: whether Render or Cloudflare sets HSTS or rewrites the client IP (F1, F2), the GitHub environment and token settings (F8), R2 bucket privacy and CORS, Neon role privileges in the real project (my local migrator role is a superuser, a real Neon one should not be), and anything about the live site. The patients' records were not read.
