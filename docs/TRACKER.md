# Tracker: what is left before a real clinic

Last updated 2026-12-01. Tick a box (`[x]`) when it is done and write the date. "Me" means Claude can do it entirely in the repository; "You" means it needs an account, a person or a decision only the owner can make. Detail for each lives in `docs/RUNBOOK.md`, `docs/LAUNCH-CHECKLIST.md`, `docs/SECURITY-AUDIT-2026-12-01.md` and `docs/MVP-COMPLETION-PLAN.md`.

## 1. Code and docs (Me)

Suggested order: 1.1 → 1.2 → 1.3 → rest.

- [ ] 1.1 Commit the security fixes on `fix/security-audit` (needs your "commit") and open a draft PR
- [ ] 1.2 Merge that PR (needs your go-ahead)
- [ ] 1.3 M1.4 email invites and password reset: log-only sender locally, Resend through `fetch` in production, tests. Live only after item 2.5
- [ ] 1.4 Setup wizard screen (step by step, every step skippable)
- [ ] 1.5 Sentry wiring (opt-in, only when `SENTRY_DSN` is set, no patient data). Needs a new dependency; state its cost in `PLAN.md` §10 first
- [ ] 1.6 Pin the CI actions to commit hashes (rest of audit F8)
- [ ] 1.7 Booking approval screen shows the booker's typed name beside the matched patient (audit F7)
- [ ] 1.8 Separate table with row-level security for WhatsApp tokens, before Phase 2 (audit F9)
- [ ] 1.9 "Session 3 of 8" hint on recurring appointments
- [ ] 1.10 Invoice tax line (blocked until item 3.2)
- [ ] 1.11 Privacy, terms and DPA pages and the final booking consent wording (blocked until item 3.1)

## 2. Accounts and setup (You)

Follow `docs/RUNBOOK.md` › First-time setup.

- [ ] 2.1 Create the Render, Neon, R2 (EU jurisdiction), Cloudflare and Sentry accounts and add payment methods
- [ ] 2.2 Neon: create the roles `app_user`, `tebbak_migrator`, `platform_admin`; create a `staging` branch; cap autoscaling at 1 CU
- [ ] 2.3 R2: two private buckets, CORS for the app origins, lifecycle rule for `clinics/*/exports/`
- [ ] 2.4 Cloudflare Turnstile: one widget for production and one for staging, keys into Render (online booking stays closed in production without them)
- [ ] 2.5 Resend account and sending-domain DNS (SPF, DKIM, DMARC)
- [ ] 2.6 Render: deploy from `render.yaml` and type the secrets in the dashboard (never in the repo)
- [ ] 2.7 GitHub secrets: `RENDER_STAGING_DEPLOY_HOOK`, `RENDER_PRODUCTION_DEPLOY_HOOK`, `STAGING_DATABASE_URL_MIGRATOR`, and `PRODUCTION_DATABASE_URL_MIGRATOR` in the `production` environment. Never put the migrator URLs in Render
- [ ] 2.8 GitHub: `production` environment with a required reviewer; Settings → Actions → General → Workflow permissions set to read-only
- [ ] 2.9 Cloudflare DNS: domain and wildcard to Render, DNS-only (grey cloud)

## 3. People and legal (You)

- [ ] 3.1 Register the company and engage a lawyer: where patient data may be stored, transfer abroad, Data Protection Officer, record retention, clinic contract and DPA
- [ ] 3.2 Accountant: how tax shows on invoices and whether clinics need JoFotara
- [ ] 3.3 Clinicians review the draft specialty packs (services, prices, form templates)
- [ ] 3.4 Line up 2–3 pilot clinics

## 4. After the first staging deploy (You, with me for the checks)

- [ ] 4.1 Create the staging super-admin: `ADMIN_EMAIL=… ADMIN_NAME="…" DATABASE_URL_MIGRATOR=<staging owner url> pnpm db:create-admin`, then sign in at `admin.<domain>` and set up two-step login
- [ ] 4.2 Rate-limit address: six wrong sign-ins in a minute from your laptop are refused; one from a phone on mobile data is not (decides `CLIENT_IP_HOPS`)
- [ ] 4.3 HSTS: `curl -sI https://<clinic>.staging.tebbak.online/login | grep -i strict-transport` shows one `max-age=31536000; includeSubDomains` line
- [ ] 4.4 Open Render's own `*.onrender.com` address and confirm what it does
- [ ] 4.5 R2 buckets are private and CORS allows only the app origins
- [ ] 4.6 Neon roles: `app_user` and `platform_admin` are not superuser and do not bypass row-level security; the migrator is not superuser
- [ ] 4.7 GitHub settings from 2.8 verified
- [ ] 4.8 Restore rehearsal on a Neon point-in-time branch; write the retention window into `docs/RUNBOOK.md`
- [ ] 4.9 Dry run on staging with fake data: book, check in, call in, finish, collect, close the cash box, in Arabic and English

## 5. Before the first real patient

- [ ] 5.1 Items 3.1 and 1.11 done (lawyer's answers, privacy/terms/DPA pages, consent wording)
- [ ] 5.2 Everything in section 4 passed on staging
- [ ] 5.3 Production deployed by hand (Actions → CI → Run workflow → approve), then `pnpm db:create-admin` against production
- [ ] 5.4 Turnstile keys set in production before any clinic turns online booking on
- [ ] 5.5 Pilot per `docs/LAUNCH-CHECKLIST.md` section D

## Done

- [x] 2026-12-01 Staff UI design pass, language switch, month day window merged to `main` (PR #1)
- [x] 2026-12-01 Security audit written (`docs/SECURITY-AUDIT-2026-12-01.md`)
- [x] 2026-12-01 Audit fixes F1–F6 and F10 built and verified on `fix/security-audit` (uncommitted)
