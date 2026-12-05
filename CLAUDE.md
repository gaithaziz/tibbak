# Tebbak (طبّك): project guide for Claude

Tebbak is a multi-tenant web app for outpatient clinics in Jordan (dental, physio, dermatology, GP and most other specialties except psychiatry). Each clinic gets a branded workspace for patients, appointments, finance, online booking and WhatsApp reminders. A platform super-admin (the owner of Tebbak) manages clinics and subscriptions. Basic plan: 20 JD/month including tax, so cost per clinic must stay near zero.

**Update 2026-12-02:** brand is **TebbDesk (طبّ ديسك)**; the landing page (branch `landing-page`, static, Cloudflare) is on `tebbdesk.com`; this app is on `app.tebbdesk.com` (clinics `<slug>.app.tebbdesk.com`, super-admin `admin.app.tebbdesk.com`); there is **no staging**, production only (Render `tebbdesk-production`, Neon `main`, R2 `tebbdesk-prod`). See `docs/TRACKER.md`.

**Status (2026-12-05):** **production is live** (Render `tebbdesk-production`, Neon `main`, R2 `tebbdesk-prod`) and real clinics can be created from the super-admin console; demo clinics (`demo-<specialty>`) exist on production for checking screens (enter with a support visit, docs/DEMO-DATA.md). Everything is merged into `main` (last: PR #31, per-clinic role edits, co-owner role, the record's «البيانات» tab). Still open: see `docs/TRACKER.md` and `docs/MVP-COMPLETION-PLAN.md` (tax line on invoices, privacy/terms/DPA pages, WhatsApp Cloud API, doctor commissions, the setup wizard screen). The create-clinic error the owner hit on 2026-12-05 is not diagnosed yet: Sentry (org `tebbdesk`, project `tebbdesk-app`) now reports it with database tags on the next attempt.

Demo logins for local development are in `scripts/seed.ts` (fake accounts; never reuse elsewhere).

Next.js 16 differs from older versions (`proxy.ts` instead of `middleware.ts`, Cache Components on, `next/root-params`). Read `AGENTS.md` and the bundled docs in `node_modules/next/dist/docs/` before using a Next API you're unsure of.

## Read before working

| File | What it is | When |
|---|---|---|
| `docs/DOMAIN.md` | Entities, state machines, roles and permissions, plans and limits, money and time rules | Before touching data, business logic or permissions |
| `docs/ARCHITECTURE.md` | Stack, repo layout, multi-tenancy and RLS, auth, files, jobs, WhatsApp, security, deploy | Before adding a module, dependency, table, job or env var |
| `docs/DESIGN.md` | Design rules, tokens, formatting, components, screen index (with links to the design canvas) | Before building or changing any UI |
| `docs/MVP-COMPLETION-PLAN.md` | The six milestones left before an MVP a real clinic can use: tasks, acceptance, defaults, owner inputs | Before picking the next piece of work |
| `docs/TRACKER.md` | The checklist of what is left before a real clinic (code, accounts, legal, staging checks); tick items as they finish | At the start and end of a session, and whenever an item changes |
| `PLAN.md` | Product plan, the *why* behind every decision, open questions, decisions log | When a rule seems odd, or when scope or a decision changes |

The `docs/` files say **what to do**. `PLAN.md` records **why**. If they disagree, ask, then fix whichever is wrong.

## Non-negotiables

1. **Tenant isolation.** Every tenant table has `clinic_id` (and `branch_id` where relevant) plus a Postgres RLS policy. All tenant queries go through the tenant-scoped DB helper (`withTenant`, see ARCHITECTURE). Never bypass RLS in app code. Every new tenant table ships with an isolation test.
2. **Permissions are enforced on the server.** Every server action and route handler checks `can(member, permission, resource)`. Hiding a button is UX, not security. Use the permission keys in `docs/DOMAIN.md`; don't invent ad-hoc role checks (`if role === 'doctor'`).
3. **Medical data is sensitive.** Write an audit event for every view or change of a patient's record (DOMAIN › Audit). No patient data in logs, URLs, analytics, error messages, fixtures or screenshots. Seed and test data are fake.
4. **Arabic RTL first.** Every screen is built and checked in Arabic RTL, then English. Use logical CSS properties (`ms-`, `pe-`, `start`, `end`), never `left`/`right`. All user-facing strings go through next-intl; no hard-coded copy.
5. **Formatting rules.** Dates are always numeric (`٢٨/١١/٢٠٢٦`), never month names. Money is stored as integer **fils** (1 JD = 1000 fils). Times are stored as UTC `timestamptz` and shown in `Asia/Amman`. Phones are stored as E.164 (`+9627…`). Details: DESIGN › Formatting, DOMAIN › Money and time.
6. **Portability and no ops.** Hosting is fully managed (Render + Neon + R2): never design anything that needs a server someone has to maintain. Use plain Postgres (no vendor-only features), files through the S3 API only, one Docker image configured by env vars, and jobs in Postgres (pg-boss, inside the web process). The app must be able to move to a Jordanian host by restoring a database and changing env vars.
7. **WhatsApp.** Clinics send from their own number (Tech Provider + Embedded Signup + coexistence) and pay Meta themselves. Business-initiated messages use approved templates only. Manual `wa.me` mode must always work as a fallback.
8. **Design discipline.** Follow `docs/DESIGN.md`: no decorative UI (greetings, clocks, emoji, icon-tile grids), colour only for meaning, visual summaries at the top of dashboards, and the role-appropriate menu. Match the design canvas before inventing.
9. **Keep it boring, small and cheap.** One Next.js monolith, one Render service. No Redis, separate worker, microservices, GraphQL, separate API server or per-clinic infrastructure. Before adding any paid service, state its monthly cost in `PLAN.md` §10. Each new dependency needs a reason in the PR description. Check current library docs (Context7) before relying on memory for library APIs.
10. **Secrets.** Never commit `.env*`, keys, tokens or WhatsApp credentials. Clinic WhatsApp tokens are stored encrypted in the database.

## Conventions

- TypeScript `strict`, pnpm, Node 24 LTS. ESLint and Prettier defaults from the scaffold; don't fight them.
- **Zod at every boundary**: form input, server actions, route handlers, webhooks, JSON form templates, env vars (validated once at startup).
- Server components by default. Use client components only for interactivity. Use server actions for mutations, and route handlers only for webhooks, file uploads and the public booking API.
- Feature folders (`src/features/<feature>/`) holding their components, actions, queries and schemas. Shared UI lives in `src/components/ui/` (shadcn, restyled to our tokens).
- Names: DB tables and columns in `snake_case`; TS in `camelCase`; React components in `PascalCase`; permission keys are `area.action` (`finance.view`).
- IDs are UUIDv7. Every tenant row has `created_at`, `updated_at` and `created_by` where a person did it.
- Soft-delete (`deleted_at`) for patients, appointments, invoices and clinical records. Medical and financial records are never hard-deleted from the app: their migration must `REVOKE DELETE … FROM app_user` (see `drizzle/0001_grants.sql`).
- New tenant table checklist: `clinic_id` + `tenantIsolation()` from `schema/_helpers.ts`, an index starting with `clinic_id`, a case in `rls.test.ts`, and a REVOKE if it's medical or financial.
- Errors: user-facing messages are translated and say what happened and what to do. Never show raw exceptions. Report the rest to Sentry without patient data.

## Testing

- **Vitest** for domain logic, permissions and **RLS isolation** (against a real Postgres, never mocks): "clinic A can't read clinic B" for every tenant table, and "receptionist can't read clinical notes".
- **Playwright** for the critical flows in Arabic RTL and English: booking (staff and public), check-in → call in → end session → collect payment, reminders (manual mode), super-admin status changes.
- A bug fix comes with a regression test when practical.

## Commands

```bash
cp .env.example .env.local   # once
pnpm db:up        # Docker: Postgres 17 (+ app_user role, tebbak_test DB) and S3Mock (local S3 API, bucket tebbak-dev)
pnpm db:migrate   # apply migrations as the owner role
pnpm db:seed      # fake demo clinic «عيادة سمايل» → http://smile.localhost:3000
pnpm db:seed-demo # one fake clinic per specialty, every case (docs/DEMO-DATA.md)
pnpm dev          # http://localhost:3000 (Arabic) · /en (English)
pnpm lint && pnpm typecheck && pnpm test
pnpm build
pnpm db:generate  # after schema changes: new migration in drizzle/
pnpm db:generate --custom --name <name>   # hand-written SQL (grants, revokes)
```

- Local Postgres runs on port **5433** (5432 is often taken by a Postgres already installed on the Mac).
- Vitest loads `.env.local`, so `pnpm test` runs the RLS tests (`src/server/db/rls.test.ts`) against `tebbak_test` when Docker is up. Without `TEST_DATABASE_URL`/`TEST_DATABASE_URL_MIGRATOR` they're skipped. CI sets them itself.
- Docker on this Mac runs through Colima (`colima start`).
- Playwright: `pnpm test:e2e` (headless, Arabic and English) against a seeded test database; see `tests/e2e` and `scripts/e2e.sh`.

## Shipping to production

Only when the owner says to deploy in the chat (an earlier "deploy" covers only that batch; never on your own).

1. Work on a feature branch, run `pnpm lint && pnpm typecheck && pnpm exec prettier --check . && pnpm test && pnpm build`.
2. Commit (the owner's "deploy" covers the commit and PR for that batch), write the PR body to a file (what changed, checks, no patient data).
3. `scripts/ship.sh "<PR title>" <pr-body-file>` (run it in the background; it takes 10–15 minutes): push → PR → CI → merge → approves the `production` gate through the GitHub API → migrations and the Render deploy hook → waits until Render is live. It stops at the first failure and prints the failing log.
4. Check `https://app.tebbdesk.com/login` answers, then report the PR link. To check screens live, the owner signs in to `admin.app.tebbdesk.com` in their Chrome and you enter a demo clinic with a support visit (edit mode, reason required, end it afterwards).

`gh` (account `gaithaziz`) and the Render CLI (`render login`) are signed in on this Mac. Pipeline details: `docs/RUNBOOK.md` › Deploying.

## Where things are

| Path | What |
|---|---|
| `src/app/[locale]/` | Routes (root layout sets `lang`/`dir`, fonts) |
| `src/i18n/` | next-intl routing (`ar` default, no auto-detection), request config, navigation helpers |
| `messages/ar.json`, `messages/en.json` | All UI strings |
| `src/proxy.ts` | Locale routing only (tenant is resolved on the server) |
| `src/app/globals.css` | Design tokens as CSS variables + Tailwind theme (`bg-brand`, `text-muted`, `num`, `rounded-card`…) |
| `src/lib/format.ts` | Dates, times, money (fils), phones: the only place formatting happens |
| `src/lib/host.ts`, `src/server/tenant.ts` | Host → clinic / admin / root; current clinic lookup |
| `src/server/env.ts` | Zod-validated env vars |
| `src/server/db/` | Drizzle client, `withTenant()` / `runAsTenant()`, schema (`schema/`), UUIDv7 |
| `src/server/permissions/` | Role × permission matrix, `can()`, `grantOf()`, `navFor()` |
| `src/server/auth.ts`, `src/app/api/auth/[...all]/` | Better Auth config (lazy `getAuth()`) and its HTTP handler |
| `src/server/session.ts`, `src/server/members.ts` | `getStaffContext()`: who is signed in to this clinic, with which membership |
| `src/features/auth/`, `src/app/[locale]/login/` | Login form with the code step (browser → `/api/auth`, rate-limited), sign-out button, two-factor setup, login page |
| `src/app/[locale]/account/security/` | Two-step login setup (forced for owners, optional for others) |
| `src/server/permissions/two-factor.ts` | Which roles must use two-step login |
| `src/features/staff/staff-shell.tsx` | Staff top bar (clinic, role menu, user chip, sign out) and the access-denied screen |
| `drizzle/` | Generated migrations + custom SQL (`0001_grants.sql`) |
| `scripts/seed.ts` | Fake demo data |
| `docker-compose.yml`, `docker/` | Local services |
| `Dockerfile`, `.github/workflows/ci.yml` | Production image (Render builds it), CI (lint, typecheck, tests with Postgres, build) |

## Working on this project

- For substantial work, start from the relevant doc section, state the plan, then build and verify.
- When a decision changes, update the relevant `docs/` file **and** add a row to the decisions log in `PLAN.md`.
- Open questions and legal unknowns live in `PLAN.md` §11 and §13. Don't guess legal answers in code; leave a `TODO(legal):` with the question.
- The visual source of truth is the design canvas: https://claude.ai/artifact/A8d6AuJsztqoav67jiypyq (private to the owner).
