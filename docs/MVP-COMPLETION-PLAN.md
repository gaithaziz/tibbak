# MVP completion plan

What is left between today's build and an MVP a real clinic can use, broken into six milestones a coding session can pick up one task at a time. Written 2026-11-29.

The rules from `docs/BUILD-QUEUE.md` still apply to every task: one branch per task, never `main`, never push; done means lint, typecheck, tests and build pass, an RLS case for every new tenant table, a check in the browser in Arabic (and once in English), and a log entry. `CLAUDE.md`, `docs/DOMAIN.md`, `docs/ARCHITECTURE.md` and `docs/DESIGN.md` override anything vague here. Why each product decision was made lives in `PLAN.md`.

**Size key:** S = up to a day of focused work · M = a few days · L = a week or more. Sizes are for ordering, not promises.

---

## Where we are

Built, verified and merged into `main` (as of 2026-12-01; the milestone entries in the Log below say what each added):

- Staff login with two-step login for owners, roles and permissions, audit log, read-only clinics enforced on every write.
- Patients (list, search, panel, full record), clinical notes (sign, lock, amend), tests with result upload, files through signed URLs with plan storage limits.
- Services and branch hours; appointments with an overlap-safe database constraint, free-slot finder, calendar (day, week, month), hover cards, booking dialog, quick search.
- Today dashboard (schedule, queue, coming list), manual confirm, the visit flow.
- Billing: invoices, partial payments, discounts within limits, receipts (print and WhatsApp link), void, daily cash box.
- Manual WhatsApp reminders built by a pg-boss job.
- Arabic RTL and English, sidebar shell, phone layouts.

## What changed in scope

- **Automated WhatsApp moves to Later.** Meta Embedded Signup, coexistence, webhooks with confirm/cancel buttons and the delivery log are no longer MVP. Manual mode (`wa.me` links) stays in the MVP and is enough for pilots. Reason: it depends on a registered company, Meta business verification and Tech Provider approval, none of which the code can speed up. Recorded in `PLAN.md` §12 and §14.

## Order and critical path

```
M1 Onboarding ──► M2 Packs (widgets ► dental ► physio ► tier 2) ──► M3 Finance ──► M5 Calendar ──► M4 Online booking
      │                                                                                              │
      └──────────── M6 Launch readiness: accounts and staging start now, the rest runs alongside ────┴──► first pilot
```

- **M1 first.** Nothing can reach a real clinic until a clinic can be created, staffed and set up without the seed script.
- **M2 before M3.** Session packages are shared by the physio pack and finance; building them once in M2 avoids rework.
- **M5 before M4.** The public booking page reuses the slot finder, which must know about blocked times and holidays first.
- **M6 in parallel.** Accounts, staging and the legal questions have outside lead times; the code tasks of M6 come last.

---

## M1 · Starting a real clinic

Goal: the platform owner creates a clinic, the clinic owner finishes setup in under 10 minutes and adds staff, all without touching the database.

### M1.1 Super-admin sign-in · M
- Table `platform_admins` (user id, created at) at platform level, no RLS. Super-admin lives on `admin.<APP_BASE_DOMAIN>`, which the host parser already recognises.
- Separate DB role `platform_admin` for cross-clinic queries (ARCHITECTURE › Multi-tenancy). New env var `DATABASE_URL_PLATFORM`, used only from `src/features/admin`. Every cross-clinic query writes an audit row.
- Two-step login is **always** required for super-admins, with no "remember this computer".
- Seed one fake platform admin for local development.
- **Accept when:** a clinic staff account cannot open `admin.` (tested); a super-admin without 2FA is sent to setup; admin queries never run as `app_user`.

### M1.2 Super-admin console · L
Design: canvas `#artboard-SuperAdmin`.
- Clinics list: status segmented bar and tiles (monthly revenue after tax, overdue amount), filters by status, table with plan, status pill, practitioners used/limit, storage used/limit, WhatsApp "manual", renewal date, last activity, and the action that fits the state.
- **Create clinic:** slug (checked against reserved words and existing slugs), names AR/EN, specialty pack, plan, the owner's name and email. The owner account gets a one-time password shown once to the super-admin (see M1.3 for why), and two-step setup is forced at first login.
- **Lifecycle:** tables `subscriptions` and `subscription_payments`; record a manual payment (CliQ or bank transfer), which extends `paid_until`; a daily pg-boss job `clinic.lifecycle` (03:00 Amman) moves clinics between trial, active, past_due (7-day grace, banner), read_only and suspended. Every transition is audited.
- **Limits:** practitioner seats and storage per plan (DOMAIN › Plans), with per-clinic overrides.
- **Support access:** a required reason, 30 minutes, an audit row, and a banner inside the clinic while it lasts.
- Reset a staff member's two-step login after an identity check (ARCHITECTURE › Auth gaps), audited.
- **Accept when:** a full lifecycle can be walked in the browser (create → trial → payment → active → past_due → read_only); the clinic sees the right banner at each step; RLS and role tests for the new tables.

### M1.3 Team management · M
- `/settings/team` (owner): members with role, practitioner seat ("seat 2 of 3"), status; add, change role, disable, re-enable; all audited.
- **Adding staff before email exists:** the owner sets a one-time password that is shown once and must be changed at first sign-in. Swapped for email invites in M1.4 without changing the screen.
- Practitioner seats enforced on add and on turning someone into a practitioner; the refusal shows the upgrade path and never removes anyone.
- The owner can force a password reset for a staff member (next sign-in must set a new one).
- **Accept when:** seat limit refused server-side (test); a disabled member can't sign in (test); the role matrix from DOMAIN is unchanged.

### M1.4 Email: invites and password reset · M
- `sendEmail` behind a small interface (ARCHITECTURE), Resend in production, a log-only sender locally.
- Staff invite by email link (expires in 72 hours), self-service password reset, both AR and EN, with no patient data in any email.
- **Needs from the owner:** a Resend account and DNS for the sending domain (SPF, DKIM, DMARC; PLAN §11b warns about `.online` deliverability).
- **Accept when:** invite and reset work end to end against the local sender; links are single-use and expire (tests).

### M1.5 Setup wizard and theming · L
Design: canvas `#artboard-Wizard`; steps from PLAN §6.
1. Clinic type → specialty pack (seeds services, templates and widgets from M2's pack config; until M2 lands, dental and general).
2. Identity: names, logo upload (storage, image only, compressed), brand colour from the logo plus a picker, live preview of the staff app and the booking page.
3. Branch: address, map link, phone, working hours (reuses the hours editor).
4. Services and prices, pre-filled from the pack, edited inline.
5. Team: the M1.3 form.
6. Online booking: on/off and basic rules (stored now, used by M4).
7. Reminders: template text preview and timing for **manual** reminders. No "Connect WhatsApp" (Later).
8. Done: a checklist on Today for every skipped step.
- **Theming:** derive `--brand`, `--brand-hover` and `--brand-tint` from the chosen colour in OKLCH, check that white text reaches 4.5:1 and darken until it does, fall back to ink (DESIGN › Brand colour). The logo replaces the letter mark in the sidebar and on receipts.
- A `/settings/clinic` page edits the same identity fields later.
- **Accept when:** a new clinic goes from first login to a booked appointment in under 10 minutes with every step skippable; a deliberately light brand colour is darkened to pass contrast (unit test).

---

## M2 · Specialty packs

Goal: dentists and physiotherapists get their native tools; the other specialties work from configuration. PLAN §5 build order: generic widgets first, then Tier 1, then Tier 2.

### M2.1 Pack framework · M
- One config module per pack (`src/features/packs/<pack>/`): services seed, note and assessment templates, tracked measurements, enabled widgets, wording.
- Changing a clinic's pack later adds what is missing and never deletes data.
- The patient side panel's specialty summary block (PLAN §7 › Patient side panel, item 5) reads from the pack.

### M2.2 Generic widgets · L
- **Form engine:** templates as JSON schema (fields, units, validation, sections), rendered as a form and as a read view, stored in `visits.form_responses` and linked to notes by `template_key`. Signing locks a form like a note.
- **Tracked measurements:** table `tracked_measurements` (DOMAIN), entered from forms or by hand, charted over time.
- **Session packages:** table `packages`; selling one creates an invoice (M3.2); completing a visit for that service uses a session; remaining count and expiry shown in the panel.
- **Body / region chart:** front and back outline with clickable regions; findings attach to a region.
- **Photo series:** photos grouped by region and date with a before/after comparison (uses existing files, each view audited).
- **Vitals, diagnoses, prescriptions:** template-based; a printable prescription (DESIGN › still to design: printables).
- **Treatment plan:** phases → items with price, status (planned, booked, done, cancelled), a link to the appointment, totals with paid and remaining; printable and sendable by WhatsApp link.
- **Accept when:** each widget has an RLS case and a permission test (`clinical.view_edit` / `chart.view_edit` per DOMAIN); every view and change is audited.

### M2.3 Dental pack · L
Design: canvas `#artboard-PatientRecord`.
- **Tooth chart (FDI):** permanent 11–48 and primary 51–85, patient's right on the viewer's left; conditions per tooth and surface (healthy, decay, filling, crown, root canal, missing, implant) with existing / planned / done; click a tooth for a side card with its history and "+ add procedure". Table `dental_chart_entries` (DOMAIN).
- Treatment plan per tooth (from M2.2), X-rays per tooth (`files.tooth`), dental lab work tracked as orders of type "lab" with sent and received dates.
- The panel's mini tooth chart and next planned treatment.
- **Accept when:** a full dental visit works in the browser in Arabic (chart → plan → book → complete → invoice); the receptionist sees none of the chart (test).

### M2.4 Physio pack · M
- Session packages (from M2.2) on the patient and in the booking dialog ("session 3 of 8").
- Assessment templates (initial assessment, follow-up) with pain score and range of motion feeding tracked measurements; progress charts on the record and the panel.
- **Home exercise programme per patient** (the sketch in `docs/BUILD-QUEUE.md`, remembered 2026-11-29): a per-clinic exercise library seeded with common exercises; assigning copies name and instructions with sets, reps, hold, times per day, days per week and a note; stopped, never deleted; `chart.view_edit`; a printable Arabic sheet and a WhatsApp send link, audited; a tab on the record for physio clinics.
- Recurring booking for a course of sessions (from M5.4).
- **Accept when:** a physio course works end to end (sell package → book series → assess → assign exercises → print sheet → sessions count down).

### M2.5 Tier 2 packs as configuration · M
- Fourteen packs from PLAN §5.3 as config only: services with durations and prices, note templates, measurements, enabled widgets. "Other" is the General pack.
- **Needs from the owner:** a clinician to review the templates and default services before a clinic of that type uses them. Drafts are written by us and marked "draft" until reviewed.
- Psychology and counselling stay excluded (PLAN §13 assumption).

---

## M3 · Finance basics

Goal: the owner sees the month, the accountant closes days and records expenses, every doctor sees only their own income.

### M3.1 Expenses · S
- Table `expenses` (DOMAIN: category, amount in fils, date, note, receipt file); owner and accountant (`finance.view` full); never hard-deleted.
### M3.2 Packages in billing · S
- Selling a package invoices its price once; sessions used by completed visits don't invoice again; voiding a package invoice is owner-only like any invoice.
### M3.3 Finance month screen · L
Design: canvas `#artboard-Finance`.
- Tiles: income, expenses, net (12-month sparkline, change vs last month) and patient debts (amber, split under/over 30 days); weekly income vs expenses bars; income by doctor; today's cash box with close; debts list (oldest in amber); recent expenses.
- **Export:** CSV in UTF-8 with a BOM so Arabic opens correctly in Excel. No spreadsheet library.
- Turns the hidden «المالية» menu item back on.
### M3.4 Doctor's own income · S
- `finance.view` own: a doctor sees revenue from their own visits only (test).
### M3.5 Reports · M
- Daily cash close history with differences, revenue by service and by doctor, outstanding debts, no-show rate, new patients (the owner KPIs in PLAN §4.6).
- **Needs from the owner:** the accountant's answer on how tax shows on invoices (`TODO(legal)` in DOMAIN › Money). JoFotara stays Phase 2.

---

## M5 · Calendar gaps

Goal: the calendar knows when people aren't available, takes walk-ins, and handles courses of sessions.

### M5.1 Blocked times and holidays · M
- Table `calendar_blocks`: whole clinic, branch or practitioner; one-off or weekly; reason. Holidays are clinic-wide blocks.
- The slot finder skips blocks; the calendar draws them hatched with their reason; staff booking into a block is warned and can override; online booking can't.
### M5.2 Practitioner hours · S
- Optional per-practitioner working hours that narrow the branch hours (logged as a later item in T2).
### M5.3 Walk-ins · S
- «زائر بدون موعد» on Today: patient (or new), service, the first free practitioner; creates an appointment now with `source = walk_in` and status `arrived`.
### M5.4 Recurring appointments · M
- "Repeat weekly × N" in the booking dialog; each occurrence checked for overlaps and blocks; a summary of any that couldn't be placed.
### M5.5 Rooms and moving · M
- Rooms per branch in settings; a room on the appointment with a room-overlap warning; a room filter on the day view.
- Drag a block to another time or practitioner (skipped in T3), keyboard alternative kept.

---

## M4 · Online booking

Goal: a patient books from the clinic's own page in under a minute, and reception stays in control. Design: canvas `#artboard-BookingPick`, `#artboard-BookingDone`; rules in DOMAIN › Booking rules.

### M4.1 Booking settings · S
- `/settings/booking`: on/off, bookable services (`is_bookable_online`) and practitioners, minimum notice (2h), horizon (30 days), buffer, and **needs approval by default** (auto-confirm is opt-in).
### M4.2 Public booking page · L
- `<slug>.<domain>/book` in the clinic's brand: service → day strip → time grid (slot finder, taken slots struck through, "any doctor" by default) → name and phone → «تأكيد الحجز».
- Public route handler (CLAUDE.md: route handlers are for the public booking API); the clinic comes from the host, queries go through `withTenant`; no staff session.
- Phone matches an existing patient → the booking links to them; otherwise a patient with `source = online` that reception verifies.
- Consent on the form (data processing, storage location per PLAN §11, WhatsApp opt-in).
### M4.3 Confirmation, change and cancel · M
- Confirmation page: summary, map link, add to calendar (`.ics`), and change or cancel through a signed link (no patient accounts, PLAN §13 Q8).
- Pending online bookings appear on Today for approval when the clinic requires it.
### M4.4 Anti-abuse · S
- Cloudflare Turnstile; rate limits per phone and per IP stored in Postgres; at most 2 future online bookings per phone.
- **Needs from the owner:** a Cloudflare Turnstile site key (`TURNSTILE_SECRET` is already in the env list).
- **Accept when:** booking works on a phone in Arabic end to end; limits and Turnstile refusals are tested; no patient data appears in URLs.

---

## M6 · Launch readiness

Goal: a pilot clinic can enter real patients safely. Accounts and legal start now; the code tasks finish last.

### M6.1 Accounts and staging · M (start now)
- Render (Frankfurt, one web service from the Dockerfile), Neon (main and a staging branch; roles `app_user`, migrator, `platform_admin`; autoscaling capped at 1 CU), R2 bucket in the EU jurisdiction with CORS for signed uploads, Cloudflare DNS for `tebbdesk.com` with the wildcard, Sentry project.
- CI deploys only after checks pass; migrations run as the migrator in the CI deploy job before the deploy hook (moved out of Render's pre-deploy step on 2026-12-01 so the owner password isn't in the web service); a staging service on `*.staging.tebbdesk.com` with fake data only.
- Behind Render's proxy, make Better Auth read the client IP from `X-Forwarded-For` so rate limits work (ARCHITECTURE › Auth).
- **Needs from the owner:** creating the accounts and adding payment methods; secrets go into Render's settings, never the repo.
### M6.2 Backups and restore · S
- Neon point-in-time restore enabled; one rehearsed full restore into staging, written up in `docs/RUNBOOK.md`.
### M6.3 Security · M
- Script-src CSP with nonces; a full security review of the branch stack; dependency audit; rate limits confirmed on login, booking and any webhook.
### M6.4 End-to-end tests · M
- Playwright (headless) for the flows in CLAUDE.md › Testing, in Arabic and English: staff booking, public booking, check-in → call in → end session → collect, manual reminders, super-admin status changes. Runs in CI.
### M6.5 Installable app · S
- Manifest, icons and an install prompt; offline shows a "no connection" page only. No patient data is stored offline.
### M6.6 Data export · M
- Owner or super-admin requests an export; a pg-boss job builds CSVs per table plus a files ZIP and sends a short-lived signed link (by email after M1.4). Audited.
### M6.7 Legal and content before the first real patient · owner
- Lawyer: data residency and transfer (PLAN §11 questions 1–5), DPO, the clinic contract and DPA, medical record retention.
- Accountant: tax on invoices, whether clinics need JoFotara.
- Company registration (needed for contracts, and later for Meta).
- Privacy policy, terms and DPA pages; the consent wording updated to the lawyer's answer.
### M6.8 Pilot · owner + us
- 2–3 pilot clinics (PLAN Phase 0); onboarding checklist; a way to reset demo data; a simple support routine.

---

## Needs from the owner, by when

| What | Needed by | Why |
|---|---|---|
| Resend account and DNS for the sending domain | M1.4 | Staff invites and password reset |
| Clinician review of templates and default services | M2.3–M2.5 | Clinical content must be right before a clinic relies on it |
| Accountant's answer on tax and JoFotara | M3 | How tax appears on invoices |
| Cloudflare Turnstile keys | M4.4 | Anti-spam on public booking |
| Render, Neon, R2, Cloudflare, Sentry accounts | M6.1 (start now) | Staging and production |
| Lawyer engagement and company registration | before the first real patient | Data residency, contracts, DPA |
| 2–3 pilot clinics | M6.8 | Real feedback before launch |

## Defaults taken (change any of them in PLAN.md's decisions log)

- Staff are added with a one-time password until email exists; then email invites replace it on the same screen.
- Online booking needs approval by default; auto-confirm is a setting.
- No patient accounts; change and cancel use signed links.
- Exports are CSV (UTF-8 with BOM) plus a files ZIP; no spreadsheet library.
- Holidays are clinic-wide blocks; staff may override a block with a warning, online booking may not.
- The installable app keeps no patient data offline.
- Support access lasts 30 minutes per grant.
- Psychology and counselling stay out of scope.

## Later (not MVP)

Automated WhatsApp (Embedded Signup, coexistence, confirm/cancel webhooks, delivery log, Meta template library), doctor commissions, insurance claims, JoFotara, multi-branch and custom roles, custom WhatsApp templates, automated subscription billing, patient portal, inventory, cross-clinic analytics. See `PLAN.md` §12.

---

## Log

### M1.1 · super-admin sign-in · branch feat/m1-1-superadmin-auth
- Status: done
- Built: `platform_admin` DB role (docker init, CI, `.env.example`), table `platform_admins` (no access for `app_user`), audit policies for platform events, `platformDb()`, `getAdminContext()`, `AdminGate`/`AdminShell` (ink, no clinic colour), admin login on `admin.` without "remember this computer" or the clinic password hint, forced two-step setup, a console placeholder that M1.2 replaces, proxy gate for the admin host, seeded `admin@tebbak.test`. Tests: role separation on real Postgres (app role can't read the admin list, platform role can't read patients or members, platform audit rows invisible to clinics and immutable). Browser: staff account refused on `admin.`, admin forced through two-step setup, console opens.
- Decisions: the platform role gets explicit grants table by table, never BYPASSRLS (Neon doesn't hand that out, and explicit grants keep the blast radius visible). The 2FA reset tool and "remember this computer" enforcement on the server side come with M1.2.

### M1.2 · super-admin console · branch feat/m1-2-superadmin-console
- Status: done
- Built:
  - **Console** (`admin.<domain>`): clinics list (status tiles; plan, status, practitioners/limit, storage/limit, last activity, renewal), create clinic (30-day trial, first branch, owner; a new owner gets a one-time password shown once), clinic detail (limits, record payment with suggested amount, payments list, manual status change with reason, team with "reset two-step login" and "new one-time password").
  - **Lifecycle**: pure rules (`rules.ts`: trial 30 days, 7 days past due, then read-only to day 30, then suspended; payments extend `paid_until`; month-end clamped) and a nightly `clinic.lifecycle` pg-boss job (03:00 Amman) on the platform connection. It never archives.
  - **Support access**: 30 minutes, reason required, read-only (`runStaff` refuses writes), banner for the viewer and for the clinic's staff. The viewer signs in on the clinic's own address with their admin account and two-step code.
  - **One-time passwords**: `users.must_change_password`; the first sign-in goes to `/account/password`, then two-step setup for owners.
  - **Database**: tables `subscription_payments` and `support_grants` (clinic can read, only the platform role can write), `clinics.extra_practitioners` and `storage_limit_gb`, migrations 0017–0019 (explicit grants, column-level on patients/files/sessions/accounts: counts and sizes only, never patient fields or tokens).
- Tests: rules (10), console service on real Postgres (create, taken slug, payment, status reason, lifecycle, support grant, 2FA reset and sign-out, one-time password), RLS isolation case for both new tables, role-separation test updated. Browser (Arabic): list, create, detail, payment, owner forced to change the one-time password then to two-step setup, support viewer sees the read-only banner. The test clinic was removed afterwards.
- Decisions: status label for the grace stage stays `past_due` (matches DOMAIN). Support access works through a real sign-in on the clinic's address rather than a token jump, because cookies are per subdomain. Writes during support access are refused in `runStaff`; the Today screen's idempotent reminder build still runs.
- Not done (M1.4): emailing the one-time password and invites; for now the admin hands the password over.

### M1.3 · team management · branch feat/m1-2-superadmin-console (continued)
- Status: done
- Built: `/settings/team` (owner only, linked from Settings): members with role, practitioner seat ("seats 2 of 3"), status; add a person with a one-time password shown once (must be changed at first sign-in, then two-step for owners), change role, toggle practitioner, disable / re-enable (signs them out), new one-time password. All audited (`member.*`). Migration 0020 adds `members.credentials_managed`.
- Tests (real Postgres): owner-only, seat limit refused on add and on turning someone into a practitioner (nobody removed), disabled member fails `findActiveMember`, owner and self protected, other-clinic member not found, new password only for accounts this clinic created. Browser (Arabic, phone width): page, add form, one-time password shown; the test member was removed.
- Decisions: an email that already has an account is refused (`email_in_use`) instead of attaching it: the account may belong to another clinic, and an owner must never be able to reset someone else's password across clinics. Joining existing accounts to a second clinic comes with email invites (M1.4). The owner role is only changed by the platform. The seat count includes the owner when they treat patients.

### M1.5 · setup checklist and theming · branch feat/m1-2-superadmin-console (continued)
- Status: done for the core; logo upload and a step-by-step wizard screen are deferred (see Decisions).
- Built:
  - **Theming** (`src/lib/brand.ts`): `deriveBrand` makes `--brand`, `--brand-hover` and `--brand-tint` in OKLCH, darkens until white text reaches 4.5:1, and falls back to ink for near-white or grey colours. Applied to the staff shell, login, password and two-step screens. Unit tests include a deliberately light colour that gets darkened.
  - **`/settings/clinic`** (owner): names, colour (presets plus picker, live preview and contrast note), branch address, phone and map link, online-booking switch (stored for M4).
  - **Setup checklist** on Today for owners: identity, hours, services, team, booking, each linking to its page, computed from the data, dismissible ("Later").
- Tests: identity and setup progress on real Postgres (owner only, validation, save, progress, dismissal kept), brand tests (5). Browser (Arabic, phone width): clinic settings and Today checklist.
- Decisions: the checklist replaces the 8-step side-rail wizard, because every step already has its own page and a checklist lets the owner skip any of them; the pack is chosen by the platform at clinic creation. Logo upload (image-only, compressed, S3) is not built: it needs the upload pipeline and receipt changes, so it moves to its own task. The live preview shows the staff app mark and a button; the booking page preview comes with M4. Reminder timing for manual mode has no settings yet (fixed at 16:00 the day before).

### M1.5b · clinic logo · branch feat/m1-2-superadmin-console (continued)
- Status: done
- Built: logo upload on `/settings/clinic` (owner only). The browser shrinks the image to at most 256px PNG; a server action checks the file's real bytes (PNG, JPEG or WebP, 400 KB max, never SVG), stores it in the private bucket under `clinics/{id}/logo/{version}.ext`, replaces and deletes the old object, audited. `/api/logo/{slug}` serves it (public like the clinic name, cacheable because the URL carries the version, `nosniff` and a locked-down CSP). The logo replaces the letter mark in the sidebar, phone bar and sign-in page, and shows on receipts when there is one.
- Tests: byte sniffing (SVG and GIF refused), owner only, size and type limits, store, replace (old object deleted) and remove against real Postgres and S3Mock. Browser: uploaded a 600px image, it was shrunk to 256px (5 KB), shown in the header and the picker, served with 200 and `image/png`; removed afterwards.
- Decision: logo goes through a server action (small file), not the signed-URL path used for patient files, so a bad file never reaches storage and the key is chosen by the server.

### M1 review fixes · branch feat/m1-2-superadmin-console (continued)
Code review (high) of M1 found eight issues; all fixed.
- **Platform role and two-step secrets:** migration 0021 replaces its full SELECT on `two_factors` with column grants (`id`, `user_id`); a test proves selecting `secret` fails.
- **Lifecycle:** inside the covered period the nightly job changes nothing, so a manual `read_only`/`past_due` (or an `active` clinic without `paid_until`) survives; it only moves down after coverage ends. Tests updated.
- **Shared accounts:** "managed by clinic" moved from the member row to `users.managed_by_clinic_id`; the platform clears it when it makes an existing account an owner of another clinic, so the first clinic can no longer reset it. Tests for both.
- **Support access:** members under a support grant are `readOnly`, which `can()` enforces for write and upload (not only `runStaff`); Today skips the reminder build for them.
- **Banners:** trial or subscription ending within 7 days, and past due with the date read-only mode starts.
- **Minor:** adding an email that already has an account gives a vague refusal, audited and limited to 5 per hour per clinic; the replaced logo object is deleted after the transaction commits.
- Left as is: support audit rows still carry the owner's role (the actor user id is the admin's, and the platform log has the grant and its reason).

### M2.1 · pack framework · branch feat/m2-1-pack-framework
- Status: done for the framework; the panel's specialty block waits for the first widget (see Decisions).
- Built: `src/features/packs/` with one typed config per pack (services seed, widgets, summary kind, draft/reviewed status) for General, Dental and Physio; `getPack` falls back to General for unknown keys; `applyPack` (owner only, audited) sets the clinic's pack and adds only the suggested services the clinic lacks (matched by Arabic name), so edited, switched-off and other-pack services are never touched; a pack picker on `/settings/clinic`.
- Tests: config sanity, owner only, unknown pack refused, first apply adds all, second adds none and keeps an edited price and a switched-off service, switching packs adds without removing (real Postgres). Browser (Arabic, phone width): applied Dental to the demo clinic (2 services added, then removed again).
- Decisions: the platform doesn't seed services when it creates a clinic (its role has no access to `services`), so the owner applies the pack from settings, and the setup checklist already prompts for services. The patient panel's specialty block is not added yet: every summary kind (tooth chart, package progress, tracked measurement) needs data from M2.2/M2.3, and an empty slot would be dead code; it will read `getPack(...).summary` when the first renderer lands. Note and assessment templates and measurements per pack join the config in M2.2. Prices are suggestions and every pack is marked draft until a clinician reviews it.

### M2.2a · form engine · branch feat/m2-2-form-engine
- Status: done (first widget of M2.2).
- Built: templates as validated JSON (`template.ts`: text, long text, number with unit and range, scale, yes/no, select, multi-select, date; sections; required fields; hints) with one zod validator that drives the editor, the read view and what is stored (unknown keys refused, empty dropped, a draft may be partial, signing demands the required fields). Built-in templates (`templates.ts`): vitals, physio initial assessment, physio follow-up, dental medical history; each pack lists the templates it offers. Table `form_entries` (migration 0022) with RLS, no hard delete for the app role and a trigger that locks a signed row; service with create, save, sign and amend (a correction is a new signed row pointing at the original); audited without values; a **Forms** tab on the patient record (start from the pack's list, edit drafts, read signed forms, correct them).
- Tests: engine (template validity, ranges, options, required-on-sign, non-objects), service on real Postgres (pack gating, receptionist and non-owning doctor refused, author-only edits, partial drafts, sign needs required fields, database refuses edits to a signed row and hard deletes, amend keeps the original, clinic isolation, audit rows carry no values). Browser (Arabic, phone width): created a dental history, signing without the required reason was refused with the field named, filled and signed, read view and "correct" link shown; the demo data was removed.
- Decisions: forms get their own table instead of `visits.form_responses` so each form can be signed, locked, corrected and audited on its own (DOMAIN updated). Templates are code-defined for now; clinic-editable templates are not planned for the MVP. Tracked measurements, which read numbers from these forms, are the next widget.

### M2.2b–d · measurements, packages, treatment plan · branch feat/m2-2-widgets
- Status: built and tested; **not yet checked in the browser** (paused here by the owner). Remaining in M2: dental tooth chart and panel summary, physio exercises and progress extras, diagnoses/prescriptions and a printable prescription, body chart, photo series, Tier 2 packs as config.
- **Tracked measurements** (migration 0023): readings are added when a form is signed (template fields carry a `measurement` key) or by hand; never edited or deleted by the app; a Progress tab charts each measurement the pack tracks, with change since the first reading.
- **Session packages** (migration 0024): selling (needs `payments.collect`) adds the package price to the patient's open invoice through the new shared `addInvoiceItem`; ending a visit for that service uses one session (earliest expiry first, once per appointment, database check keeps used ≤ total) instead of billing the visit; progress and selling live in the patient panel for packs with the packages widget.
- **Treatment plans** (migration 0025): plans of phased, priced items, optionally per tooth (FDI validated in `src/features/dental/fdi.ts`); `chart.view_edit` (doctor writes, assistant reads, reception none); done is final, cancelled can be restored; totals (all, done, remaining) ignore cancelled; Plan tab with a print button. Items marked done do not add an invoice line (the visit already bills the service); the "booked" status exists in the service but has no UI until booking from a plan item is built.
- Tests added for each (real Postgres): permissions, validation, billing interplay, isolation, no hard delete.

### M2.3 · dental tooth chart · branch feat/m2-2-widgets (continued)
- Status: done. Browser-checked (Arabic) together with the earlier widgets: Progress readings, packages block in the panel, treatment plan items, and the chart; demo data removed.
- Built: `dental_chart_entries` (migration 0026), an append-only log (the app can't edit or delete) of findings per tooth (FDI, permanent and primary) and optional surface with condition (healthy, decay, filling, crown, root canal, missing, implant) and status (existing, planned, done); the chart shows the latest entry per tooth and surface, and "healthy" clears one. A **Teeth** tab on the record for dental clinics: the FDI grid (patient's right on the viewer's left, scrolls sideways on narrow screens), a card per tooth with findings, history and a form to add one. The patient panel's specialty block for dental: mini chart and the next planned treatment from the plan. Permissions: `chart.view_edit` (doctor writes, assistant reads, reception none).
- Tests: FDI validity and chart reduction (pure), and the service on real Postgres (permissions, validation, whole-tooth-only conditions, append-only, isolation).
- Decisions: X-rays per tooth (`files.tooth`), dental lab orders with sent/received dates, and "add procedure" straight into the plan from the tooth card are not built yet.
- Fixes found while checking: tab bar scrolls sideways when there are many tabs; the Progress card's change text wraps under the number.

### M2.4 · physio home exercise programme · branch feat/m2-2-widgets (continued)
- Status: done (session packages and the Progress tab, the other physio pieces, were built earlier; recurring booking waits for M5.4).
- Built: tables `exercises` (clinic library, seeded from the physio pack when it is applied; a custom exercise typed at assign time joins the library) and `exercise_assignments` (name and instructions copied at assignment, sets, reps, hold, times per day, days per week, note; stopped, never deleted) in migration 0027. An **Exercises** tab for physio clinics: assign, stop, print an Arabic sheet (the shell and buttons hide in print), and a WhatsApp send button that audits the share and opens the wa.me link with the programme text (Arabic digits). `chart.view_edit`: doctor writes, assistant reads, reception none.
- Tests: Arabic dose and message text, pack seeding once, permissions, dose validation, custom exercise, copy-on-assign, stop and share audit, isolation, no hard delete. Browser (Arabic): assigned from the library, dose line and instructions shown; demo data removed.
- Decisions: eight seed exercises written by us, marked draft until a physiotherapist reviews them. No library settings page yet (add by assigning a custom one).

### M2.2e · prescriptions and diagnoses · branch feat/m2-2-widgets (continued)
- Status: done. Diagnoses are a form template (`diagnosis`: text, ICD code, suspected or confirmed, notes) offered by every pack through the form engine. Prescriptions are their own tables (migrations 0028–0029): a complete document with 1–15 medications (drug, dose, frequency, duration, instructions) written for today's visit by a doctor with clinical write access to the patient; immutable (the app can't edit or delete), a mistake is voided with a reason and stays in the record. A **Prescriptions** tab with a print button (the shell hides in print, the clinic and patient names appear on paper), void, and audit rows without drug names.
- Tests: permissions, validation, ordering, void rules, immutability at the database level, isolation, audit content. Browser (Arabic): wrote and read a prescription; demo data removed.
- Decision: prescriptions are not signed in two steps like forms: writing one is the act of issuing it. No drug database or interaction checks (out of scope for the MVP).

### M2.2f · body chart and photo series · branch feat/m2-2-widgets (continued)
- Status: done. This completes M2.2 (form engine, measurements, packages, vitals and diagnoses, prescriptions, body chart, photo series, treatment plan).
- **Body chart** (migration 0030): front and back outlines with 33 clickable regions (keyboard accessible; the patient's right is on the viewer's left in the front view and on the right in the back view), each with an append-only log of findings (pain, injury, swelling, limited movement, other; active or resolved; short note); the current picture is the latest entry per region and kind. `chart.view_edit`. A **Body** tab for packs with the widget (General and Physio).
- **Photo series**: `files.region`; progress photos upload through the existing signed-URL pipeline with a region chosen first; a **Photos** tab groups them by region oldest to newest, with a before/after pair per region, each image loaded through a short-lived signed URL (permission check and one audit row per view).
- Tests: region geometry and left/right orientation, latest-per-kind state, permissions, validation, append-only, isolation, confirmed-photos listing. Browser (Arabic): marked a finding on the knee, uploaded two photos to the same region and saw the before/after pair; demo data removed.
- Decisions: the outlines are simple stylised shapes, not anatomical drawings; replacing them later only changes `regions.ts`. Photo views audit one row per image shown, which is noisy on long series; revisit if it matters.

### M2.5 · Tier 2 packs as configuration · branch feat/m2-2-widgets (continued)
- Status: done, with drafts that need clinician review before a clinic of that type relies on them.
- Built: twelve config-only packs (dermatology, aesthetics and laser, pediatrics, internal medicine, OB/GYN, ENT, ophthalmology, orthopedics, cardiology, urology, nutrition, speech and occupational therapy) next to General, Dental and Physio. Each is a services catalogue with durations and suggested prices, the widgets it turns on (forms, measurements, packages, body chart, photo series, treatment plan), its forms (diagnosis, vitals) and tracked measurements (a height measurement was added for pediatrics and nutrition). General practice is the General pack ("Other"). Psychology and counselling stay excluded. The platform's create-clinic form and the owner's picker list all packs. The patient panel's specialty block now also covers packs whose key figure is one measurement (latest value and change since the first reading).
- Tests: every pack is internally consistent (measurements exist in the catalogue, summaries match enabled widgets, all marked draft); browser: switched the demo clinic to Internal medicine and saw its key measurement on the panel; restored.
- **Needs from the owner (unchanged):** a clinician for each pack to review the default services, prices and form templates; until then every pack shows as a draft in the config and no clinic is told otherwise. There is no in-app "draft" label yet.

## M2 summary
All of M2 is built: pack framework (M2.1), generic widgets (form engine, measurements, packages, vitals and diagnoses, prescriptions, body chart, photo series, treatment plan), dental (tooth chart and panel summary), physio (packages, assessments with charts, exercise programme) and the Tier 2 packs. Not built from the M2 list: X-rays attached per tooth in the chart UI (the `files.tooth` column exists), dental lab orders with sent/received dates, "add to plan" from a tooth card, booking a series of physio sessions (M5.4), and a "session 3 of 8" hint inside the booking dialog.

### M3 · finance basics · branch feat/m3-finance (from feat/m2-2-widgets)
- Status: M3.1, M3.2, M3.3, M3.4 done; M3.5 done except the tax line on invoices (waiting on the accountant, `TODO(legal)` in DOMAIN › Money).
- **M3.1 expenses:** table `expenses` (migration 0031; 0032 revokes DELETE and UPDATE, then grants UPDATE on the void columns only, so an amount can't be edited and a row can't be deleted). Owner and accountant add them; a mistaken one is voided with a reason, stays in the book and drops out of the totals. Dates are Amman days, never in the future. Audit rows carry ids and amounts, never the note. **Not built:** the receipt file (DOMAIN lists `receipt_file_id`); add it when someone asks.
- **M3.2 packages:** already done with M2's packages (selling invoices the price once, a visit that uses a session adds no line, voiding stays owner-only). Nothing new needed.
- **M3.3 month screen** at `/finance` (menu entry back on): tiles for income, expenses, net (12-month line, change vs last month) and patient debts (amber, with the part older than 30 days); income vs expenses by week; today's cash box with a link to close it; income by doctor; oldest debts; recent expenses with add and void; `?month=` navigation, never into the future. CSV export at `/api/finance/export` (UTF-8 BOM, one row per payment or expense, payments listed by invoice number with no patient names, formula-safe cells, audited as `finance.export`, refused in support mode). No spreadsheet library.
- **M3.4 doctor's own income:** a doctor now gets «المالية» in the menu and sees only the value of their own visits for the month (tests: another doctor's visits and voided invoices never count). Changed `navFor` and its test for this.
- **M3.5 reports** (same screen, below the numbers): visits completed, no-show rate, new patients, income by service, cash-box closes with differences.
- **Decisions taken (change in PLAN's log if wrong):** *Income* = payments received in the month (cash basis, Amman time). *Income by doctor* = list-price value of the visits that started in the month, before discounts, voided invoices left out; lines without a visit (packages) show as one "other" row. So the doctor figures don't add up to the income tile, and the screen says so. Debts' age counts from the invoice date.
- Tests: `src/features/finance/service.test.ts` (11, real Postgres: permissions, validation, void and audit, grants, month sums, debts by age, doctor scope, reports, CSV, clinic isolation) and an expenses case in `rls.test.ts`. 333 tests pass; lint, typecheck, build clean. Browser (Arabic, accountant and doctor): checked the screen, added an expense, CSV bytes, doctor view, doctor refused the export; fixed the negative net and the percent showing reversed in RTL. Demo data restored.

### M3 completion · branch feat/m3-finance (continued)
- Asked for after review: bills, salaries and unpaid patients were thin, so they are now complete for the MVP.
- **Monthly bills and salaries:** tables `recurring_expenses` (migration 0033; never deleted, stop instead) and `expenses.recurring_id`; migration 0034 adds a partial unique index so a bill has at most one live entry per month (a voided one can be recorded again). Section «الفواتير والرواتب الشهرية» on the finance screen: add an item (category, what or the employee's name, amount, due day 1–28), see each as upcoming, late (amber), paid or stopped, press «تم الدفع» to record it (dated on its due day, or today if that day hasn't come), stop or resume. Owner and accountant only; audited (`expense.recurring_record`, `recurring_expense.*`). A salary is one item per employee, named in the "what" field; there is no payroll, tax or social-security calculation.
- **Unpaid patients:** full page `/finance/debts` (everyone who owes, oldest first, file number, the date in amber when older than 30 days); names on both lists open the patient, where the payment is collected.
- Tests: 3 more in `service.test.ts` (recurring permissions and validation, once-per-month, voiding frees the month, future month and stopped refused, clinic isolation, full debts) and a recurring case in `rls.test.ts`; 337 pass. Browser (Arabic, accountant): added a salary, saw it late, marked it paid and saw it move into the expenses and the totals; opened the debts page. Demo data restored.
- Still not built: receipt file on an expense, doctor commissions (Pro), the tax line on invoices (waits on the accountant).

### M5 · calendar gaps · branch feat/m5-calendar (from feat/m3-finance)
- Status: M5.1–M5.5 done, with the limits below.
- **M5.1 blocked times and holidays:** table `calendar_blocks` (migration 0035; never deleted, removed with `deleted_at`): whole clinic or one practitioner, one-off (any date and time range, or whole days) or weekly (weekday and time, optionally between two dates). Owner manages them at `/settings/calendar`. The slot finder treats blocks as busy time; booking or moving into one returns `blocked` with the reason and staff can book anyway (the booking dialog and the move dialog show the reason and a button; series occurrences after the first never override); the day view draws them hatched in amber with the reason; a doctor sees clinic-wide blocks and their own. Online booking (M4) will simply not pass the override. Week and month views don't draw blocks yet.
- **M5.2 practitioner hours:** `members.working_hours` (null = follow the branch). The finder offers a doctor only inside both the branch's and their own hours. Edited per doctor at `/settings/calendar` with the same editor as the branch hours. Staff can still book outside hours by hand, as before.
- **M5.3 walk-ins:** «زائر بدون موعد» on Today for any role that can book: existing patient (search) and service; the appointment starts now with `source = walk_in`, status `arrived`, with the first practitioner who is free for the service's length and not blocked (or the one chosen); doctors can only register themselves. A brand-new patient is created from «موعد جديد» first.
- **M5.4 recurring:** «التكرار» in the booking dialog: every week × 2–12, same local time. Each visit is checked for overlap, blocks and room; the first may use the override, the rest never do; the dialog lists what couldn't be placed. Nothing placeable is a plain failure. No link between the visits yet (cancelling one doesn't touch the others), and the "session 3 of 8" hint is still not built.
- **M5.5 rooms and moving:** table `rooms` (never deleted, stop instead) and `appointments.room_id`; rooms are added in `/settings/calendar`; a room picker in the booking dialog; a busy room warns (same "anyway" button), never blocks by itself; the day view has a room filter and the details dialog shows the room. Moving: drag an appointment in the day view to another time or practitioner (snaps to 15 minutes, mouse only; touch screens and keyboard use the Move dialog, which also asks for confirmation on a block or busy room).
- Tests: `blocks.test.ts` (pure expansion), `calendar/service.test.ts` (14: permissions, validation, blocked booking and override, finder skipping blocks, personal vs clinic blocks, isolation, busy room and override, inactive room, practitioner hours set and cleared, series with a blocked week, series cap, walk-ins and doctor scope) and cases in `rls.test.ts`; 352 tests pass; lint, typecheck, build clean. Browser (Arabic, owner): added a room and a block, saw the hatch, the finder skip it, a series with one blocked week, drag into a block (warning), drag to a free spot (moved), a walk-in (shows under «ينتظرون»). Demo data restored, except that the demo owner (Heba) now has two-step login set up with a secret I generated (fake account).

### Limits and gaps closed · branch feat/m5-calendar (continued)
Everything listed as "not built" or a limit in the M2, M3 and M5 entries above, except what needs the owner (below):
- **Calendar:** blocks and holidays show in the week view (a chip per block, «اليوم كاملًا» for a whole day) and the month view (the day tinted amber with the reason). Moving: touch screens press and hold for about half a second, then drag (a quick swipe still scrolls); keyboard: Alt + ↑/↓ moves 15 minutes, Alt + ←/→ moves to the neighbouring practitioner (arrows follow the screen direction in Arabic). Weekly series share a `series_id` (migration 0037); the cancel dialog offers «إلغاء هذا وما بعده من السلسلة» (only booked and confirmed visits from that one on; each needs the cancel right). The booking dialog says «هذه الجلسة 3 من 8» when the patient has a usable package for the service (visits already booked count; nothing shown when every session is used or booked). The walk-in dialog can create a new patient from a phone number.
- **Dental:** X-rays per tooth (upload and open from the tooth card, signed URLs, audited); lab orders (migration 0038: lab, tooth, sent and received days on `orders`) with «أُرسل اليوم» and «استُلم اليوم», in order and once each, amber when overdue; «إضافة إلى الخطة» on the tooth card (puts the item on the latest plan, opening one if none).
- **Plan items:** «حجز موعد» opens the booking dialog with the patient chosen; the item becomes «محجوز» with the visit's date and time; finishing the visit marks it done, cancelling the visit puts it back to planned.
- **Packs:** every draft pack now shows a «مسودة» label in the owner's picker and the platform's create-clinic list.
- **Other debts (2026-12-04):** Finance › «الديون» tab (`/finance?tab=debts`): what the clinic owes (lab, supplier, loan) and what non-patients owe it (insurer, company, staff advance). Tables `debts` and `debt_payments` (migrations 0058–0059: RLS, no DELETE, only cancel/void columns updatable). Pay in parts up to what's left (row lock against double payment); a payable's payment is also an expense; voiding the payment voids it. Overdue (due date passed, money left) shows amber. Owner and accountant only; audited (`debt.create`, `debt.payment`, `debt.payment_void`, `debt.cancel`) with amounts, never the party or note. In the clinic data export. **Not built:** money received on a receivable isn't counted as income (income is still only patient payments).
- **Expense sales tax (2026-12-04):** optional «ضريبة المبيعات المشمولة» on an expense (migration 0057: `tax_fils`, checked 0 ≤ tax ≤ amount, not updatable by the app). A 16% button fills the tax inside the typed amount (amount × 16/116). The expense list shows «منها ضريبة …», the Expenses tab shows the month's tax total, and the CSV export has a `tax_jd` column. Recurring bills record with no tax. Recording the tax is bookkeeping only: whether a clinic can reclaim it is the accountant's call (medical services are sales-tax exempt).
- **Expenses:** receipt photo or PDF per expense (migration 0039–0040; stored under `clinics/{id}/receipts/`, 10 MB cap, counts toward the plan's storage, opened through a signed URL with an audit row; owner and accountant only).
- **Also fixed:** `isDateKey` now rejects days that don't exist (2031-02-31).
- Tests: 362 pass (new: week/month helper, series linking and cancel-following, package hint, lab orders, tooth files, add-to-plan, plan items following visits, receipts).
- **Still open, and why:** M1.4 email invites and password reset (needs your Resend account and DNS records); the tax line on invoices (the accountant's answer); doctor commissions (Pro plan, later by decision); clinician review of the draft packs (needs clinicians); the exact wording of legal text (M6.7).

### M4 · online booking · branch feat/m4-online-booking (from feat/m5-calendar)
- Status: M4.1–M4.4 done. **Needs from the owner:** a Cloudflare Turnstile site (site key and secret) before a real clinic turns booking on.
- **M4.1 settings** at `/settings/booking` (owner): on/off, approval required (default on; auto-confirm is opt-in), minimum notice (default 2 h), horizon (default 30 days, up to 90), buffer, which doctors and which services (`services.is_bookable_online`) are open to booking, and the clinic's public link with a copy button. Stored in `clinics.settings.booking`; read leniently with clamps (`src/features/booking/settings.ts`). The old on/off switch in the clinic form writes the same field. The setup checklist step now points here.
- **M4.2 public page** `<slug>.<domain>/book` (also `/en/book`), in the clinic's colours and logo, phone first: service → doctor («أي طبيب متاح» by default) → day strip → time grid (taken times struck through, never anything about who took them) → name and phone → consent → «تأكيد الحجز». No sign-in, no accounts. The slot rules are the staff finder's rules plus notice, horizon, buffer, bookable doctors, doctors' own hours and blocks, re-checked on the server when booking; the database's overlap rule still guards the last race. A phone that matches an existing patient links the booking to that patient and changes or reveals nothing; otherwise a patient with `source = online` is created and flagged until reception presses «تم التحقق» in the patient panel (`patients.online_verified_at`). Public API (route handlers, as the rules say): `GET /api/book/slots`, `POST /api/book`, `POST /api/book/manage`, `GET /api/book/ics`; each resolves the clinic from the Host header, writes through `withTenant`, answers with no-store, and refuses a foreign Origin.
- **M4.3 confirmation, change and cancel:** after booking the patient lands on `/book/manage/<secret>`: summary, address with map link, phone, «إضافة إلى التقويم» (`.ics`), change (same service, picks from the same slot grid) and cancel, allowed until the minimum notice before the visit (then it says to call the clinic). The secret is random, only its SHA-256 is stored (`appointments.manage_token_hash`), and the page is `noindex`. A changed booking needs approval again when the clinic requires it. Today shows «حجوزات إلكترونية بانتظار الموافقة» with approve and decline (migration 0041: `appointments.pending_approval`); doctors see only their own; the slot is held while pending.
- **M4.4 anti-abuse:** Turnstile (`TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET`; both set = required; neither = skipped in development and tests but **the page stays closed in production**, so it can never go live unprotected); rate limits in the existing Postgres `rate_limits` table, keyed by HMAC of the IP or phone so no raw values are stored (booking: 10 per IP per hour, 3 per phone per day; manage and ics: 30 per IP per hour; slots: 120 per IP per minute); at most 2 future online bookings per phone; booking audit rows say `actor_role = public` and carry ids only.
- Tests: `booking/service.test.ts` (13, real Postgres: page opens only for an open clinic with booking on, options, free days and grid with notice/hours/taken/blocks, unverified patient and hashed token, linking by phone and auto-confirm, server-side slot rechecks, no double booking with two doctors, two-per-phone cap, change and cancel with the notice window and clinic isolation, approvals and doctor scope, verifying, owner-only settings, rate-limit counting) and `booking/pure.test.ts` (settings parsing, rate keys, Turnstile modes, `.ics`). 381 tests pass; lint, typecheck, build clean. Browser (Arabic, phone width): booked end to end with Turnstile's published test keys, saw the pending page, approved from Today (the page then read «مؤكد»), the patient chip and verify button, the `.ics`, a cross-origin POST refused (403), a missing captcha refused, and the 429 after 30 manage attempts. Demo data restored (booking off).
- **Not done, and why:** a staff-written message to the patient after an approval or decline (WhatsApp is Phase 2; reception can use the patient's WhatsApp button); the consent wording and storage-location line are placeholders marked `TODO(legal)` in the page.

### M6 · launch readiness · branch feat/m6-launch (from feat/m4-online-booking)
- Status: everything that can be done in the repo is done. What remains needs accounts, a lawyer, an accountant and clinics (see `docs/LAUNCH-CHECKLIST.md`).
- **A real bug found and fixed first:** on a clinic's host the first-gate in `src/proxy.ts` sent every signed-out visitor to the login page, **including the public booking page**; it only worked for me because I was signed in. `/book` (and the patient's own link under it) and `/offline` are now public (`src/lib/public-paths.ts`, tested), and the end-to-end suite covers it signed out.
- **M6.1 accounts and staging:** `render.yaml` (staging and production, Docker, Frankfurt, deploys only from CI hooks, secrets `sync: false`); a pre-deploy step `node migrate.cjs` bundled into the image from `scripts/migrate.ts` (runs as the migrator role, tested against the dev database, fails loudly without the URL); CI deploys staging after green checks on `main` and production by hand with the `production` environment's approval; Better Auth now reads the client address from `cf-connecting-ip` / `x-forwarded-for` so sign-in limits count real clients. **Owner:** create the accounts and secrets (RUNBOOK › First-time setup).
- **M6.2 backups:** `docs/RUNBOOK.md` (environments, deploy, rollback, restore, moving host, support routine) and `scripts/restore-rehearsal.sh`, run for real against the local database (dump, restore into a scratch database, compare every table's row count: 52 tables, 350 rows identical). **Owner:** the same rehearsal against a Neon point-in-time branch, and note the retention window.
- **M6.3 security:** the Content-Security-Policy moved to `src/proxy.ts`/`src/lib/csp.ts` (runtime storage and Turnstile hosts) with default-src, connect-src, img-src, frame-src, form-action, frame-ancestors, object-src and base-uri locked down. **Decision:** a nonce-based `script-src` cannot work with Cache Components (Next's docs say so) and a strict hash policy was tried and left every page blank, so `script-src` keeps `'unsafe-inline'` (no `eval`, no `dangerouslySetInnerHTML` anywhere); SRI integrity hashes are on. `pnpm audit --prod`: one moderate advisory in a development-server dependency of `drizzle-kit`, not in the image. I reviewed the new public and file surfaces by hand (public booking API, manage link, receipts and exports, support-session limits, grants) and found nothing else; the automated security-review skill could not run here (no remote to diff against). Rate limits are confirmed on sign-in, booking, manage and slots; there is no webhook yet (WhatsApp is Phase 2).
- **M6.4 end-to-end:** Playwright (headless Chromium) in `tests/e2e`, Arabic and English: sign-in and direction, signed-out gating, staff booking, walk-in → call in → end session → collect, manual WhatsApp reminders, public booking with Turnstile's test keys → approval → cancel, and the super-admin's two-step setup and status change with a reason (Arabic). `pnpm test:e2e` (`scripts/e2e.sh`) migrates, resets and reseeds the demo clinic, builds, runs; CI runs it as the last step of `check`. 16 pass. Locally I used `PW_CHROMIUM_PATH` because the matching browser build wouldn't finish downloading; CI installs it normally.
- **M6.5 installable app:** manifest, generated icons (`/icons/192`, `/icons/512`, `/icons/maskable`), `public/sw.js` that only shows a «لا يوجد اتصال» page when a navigation fails (no other cache, no patient data), an install button in the staff menu, theme colour; all verified reachable signed out.
- **M6.6 data export:** Settings → «تصدير البيانات» (owner only, also in read-only status, never in a support session): a pg-boss job writes one CSV per clinic table (UTF-8 with BOM, formula-safe; a test fails if a new tenant table isn't exported or excluded on purpose), staff without credentials, and the files streamed into ZIP parts under 1.5 GB (own streaming ZIP writer, checked with `unzip -t`), with a README; 7-day signed download links; every request, readiness and download audited; one at a time, three a day. Email delivery waits for M1.4, so the link is in the page for now. **Owner:** the 8-day storage lifecycle rule on `clinics/*/exports/`.
- **M6.7/6.8:** `docs/LAUNCH-CHECKLIST.md` (legal and accountant items, accounts, the security list, the pilot steps, support routine, success measures) and `pnpm db:reset-demo` (wipes and reseeds «سمايل», refuses non-local databases unless explicitly allowed for staging). The privacy, terms and DPA pages are not written because there is no text until the lawyer answers; the booking consent wording is marked `TODO(legal)`.
- Tests: 408 unit and integration (new: public paths, CSP, ZIP and CSV, export service and job on real Postgres, tenant-table coverage guard, data-exports isolation) and 16 end-to-end; lint, typecheck, build clean.

### M1.4, guided setup and launch gaps · branch feat/launch-gaps (2026-12-01)
- Status: done in code; email goes live when `RESEND_API_KEY` and a verified sending domain exist.
- **M1.4 email:** `src/server/email.ts` (Resend by `fetch`, console in development, off in production without a key), `auth_tokens` (migration 0048: hashed single-use links, invitation 72 h, reset 1 h), owner invitations in the Add-member form (falls back to the one-time password without email), "Forgot your password?" and `/set-password/<link>` pages in Arabic and English, rate limits (3 per email, 5 per address an hour, same answer for every email), sessions revoked and the change audited. Tests on real Postgres (`account.test.ts`) and an end-to-end spec.
- **Guided setup:** `/settings/setup`, the five checklist steps one at a time with the real forms, skippable, linked from the Today checklist.
- **Also:** Sentry wiring (`@sentry/node`, scrubbed), booker's typed name on the approval screen (migration 0046), "visit 3 of 8" on recurring appointments, `whatsapp_connections` with encrypted tokens (migration 0047), CI actions pinned to hashes.
- **Found while testing in the browser:** `getLocale()` is not allowed inside server actions (Next's root params), which silently broke the first version of the invitation email; the forms now send the page language.
- **Still open (owner):** Resend account and DNS; Sentry account; everything in `docs/TRACKER.md` sections 2–5.
