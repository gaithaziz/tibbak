# Launch checklist

What must be true before the first real patient is entered. Code is done for most of it; the rest needs people.

## A. Before any clinic (owner, with the lawyer and the accountant)

| # | Item | Who | Status |
|---|---|---|---|
| 1 | Company registered (contracts now, Meta later) | owner | open |
| 2 | Lawyer answers PLAN §11 questions 1–5: where patient data may be stored, transfer abroad (EU region), whether a Data Protection Officer is needed, retention of medical records | lawyer | open |
| 3 | Clinic contract and data-processing agreement (DPA) signed per clinic | lawyer | open |
| 4 | Privacy policy, terms and DPA pages published (the booking page and the login page link to them) | lawyer + us | open: pages not built until the text exists |
| 5 | Consent wording on the public booking page updated to the lawyer's answer (`TODO(legal)` in `src/features/booking/booking-flow.tsx` and `messages/*.json › Book.consent`) | lawyer + us | open |
| 6 | Accountant: how tax shows on invoices; whether clinics need JoFotara (`TODO(legal)` in DOMAIN › Money) | accountant | open |
| 7 | A clinician reviews each pack's services, prices and form templates before a clinic of that type relies on it (packs show «مسودة» until then) | clinicians | open |

## B. Accounts and infrastructure (owner)

Follow RUNBOOK › First-time setup, then tick: Render services · Neon roles and branches · R2 buckets, CORS and lifecycle · Turnstile keys · Sentry · GitHub secrets · custom domains · restore rehearsal on a Neon branch · retention window noted · Resend account and DNS (SPF, DKIM, DMARC) for email invites and password reset (M1.4, not built until the account exists).

## C. Security, verified in the repo

- [x] Tenant isolation: every tenant table has `clinic_id`, a row-level-security policy and an isolation test; medical and financial tables have no `DELETE` grant.
- [x] Permissions enforced in the service layer on every action; read-only support access cannot write or export.
- [x] Sign-in rate limit, public booking rate limits (per IP and per phone), Turnstile on the booking page (closed in production without keys).
- [x] Security headers; Content-Security-Policy with `script-src 'self' 'unsafe-inline'` (see `src/lib/csp.ts` for why a nonce policy is not possible with Cache Components), everything else strict.
- [x] Dependency audit: production dependencies clean apart from a development-server advisory in `esbuild` reached only through `drizzle-kit` (a dev tool, not in the image).
- [x] Secrets only in environment variables; clinic WhatsApp tokens (Phase 2) stored encrypted.
- [x] Audit log for patient record views, edits, exports, receipts, settings and support access.

## D. Pilot (PLAN Phase 0): 2–3 clinics

Per clinic, in this order:

1. Super-admin creates the clinic (specialty pack, plan) and hands the owner the one-time password.
2. Owner signs in, sets two-step login, and works through the setup checklist on Today (clinic details and logo, hours, services and prices, team, online booking).
3. Owner turns on online booking only after the Turnstile keys exist and the consent wording is final.
4. Reception does a dry run on staging data first: book, check in, call in, finish, collect, close the cash box.
5. First week: a daily five-minute check-in call; log every complaint in one list.
6. Weekly: export a copy (Settings → data export) and keep it with the owner until real backups are proven.

**Support routine:** one phone number and one email; answer within one working day; never ask for a password; reproduce on staging with fake data, never on a clinic's real data; use support access only with the owner's permission, with a reason.

**Success measures for the pilot:** reception books and collects without help by day 3; no double bookings; no cross-clinic data anywhere; the cash box closes with no unexplained difference in week 2.
