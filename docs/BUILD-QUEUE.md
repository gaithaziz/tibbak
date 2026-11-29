# Build queue (unattended runs)

An ordered list of features for an agent working without the owner. Work top to bottom. Read `CLAUDE.md`, `docs/DOMAIN.md`, `docs/ARCHITECTURE.md` and `docs/DESIGN.md` first; they override anything vague here.

## Rules for every task

1. **One branch per task**, from the latest finished branch (start from `feat/staff-login`): `feat/<task-id>`. Never commit to `main`. Never push. Never merge.
2. **Done means all of:** acceptance criteria met · `pnpm lint && pnpm typecheck && pnpm test && pnpm build` green · RLS test case for every new tenant table · checked in the browser in Arabic at `http://smile.localhost:3000` (and once in `/en`) · commit with a clear message.
3. **Stop and log, don't improvise**, when:
   - a decision isn't covered by the docs or this file
   - it would add a paid service, a new env var for an external account, or a dependency that isn't obviously needed
   - it would change an existing table outside the task, or weaken RLS, permissions or tests
   - tests stay red after 3 honest attempts
   Write the question in the log, skip to the next task that doesn't depend on it.
4. **Never:** real patient data, secrets in git, external accounts (Render, Neon, Meta, Resend), deleting data, `git reset`/force operations.
5. **Match the design canvas** (`docs/DESIGN.md › Screen index`). Arabic RTL, numeric dates, fils, tokens only.
6. **Seed data:** extend `scripts/seed.ts` with fake data the feature needs, idempotently.
7. After each task, **append to the log** at the bottom: branch, what was built, decisions made, anything skipped.

Environment check before starting: `docker ps` shows Postgres (else `colima start && pnpm db:up`), `pnpm db:migrate`, `pnpm db:seed`, `pnpm dev` running on port 3000. Log in with the demo logins in `scripts/seed.ts`. The owner account has two-step login on; use the receptionist (`rahaf@smile.test`) and doctor (`omar@smile.test`) for browser checks, or re-seed a fresh DB.

---

## T1 · patients

**Build**
- Table `patients` exists; add a per-clinic file-number sequence (next `file_no` = max + 1 inside the transaction).
- Patients list page `/patients`: search by name or phone (`phoneSearchKey`), newest first, 30 per page.
- New patient dialog: name (AR required, EN optional), phone (required, `normalizePhone`), sex, DOB, national ID, allergies/conditions/medications (tag inputs), WhatsApp opt-in, data consent checkbox (required). If the phone matches an existing patient, show them and offer "open" instead of creating a duplicate.
- Patient side panel (design: PLAN.md §7 › Patient side panel): header, allergy strip, balance placeholder, appointments tab placeholder. Clinical sections hidden without `clinical.view_edit`.
- Edit patient details. Soft delete only (owner).
- Audit: `patient.view` on opening the panel, `patient.create`, `patient.update`.
- Add `appointments`-free nav: the "المرضى" link works.

**Accept when**
- Receptionist and doctor can create, search and edit; accountant can't open patients (server-side refusal tested).
- Duplicate phone is caught. Arabic-Indic digits typed into phone work.
- RLS test: clinic B can't see clinic A's patients through the queries you added.
- Audit rows are written (test).

## T2 · services and working hours

**Build**
- Table `services` (DOMAIN › Core entities): name AR/EN, duration_min, price_fils, is_bookable_online, active. Settings page `/settings/services` (owner only): list, add, edit, deactivate.
- Branch working hours editor `/settings/hours` (owner): per weekday, up to 2 ranges, stored in `branches.working_hours`.
- Members get a `working_hours` override? **No** for MVP: practitioners follow branch hours. Log it as a later item.
- Seed: dental services from PLAN.md §5 (cleaning 30 min 25 JD, filling 45 min 35 JD, exam 20 min 15 JD, root canal 75 min 120 JD).

**Accept when** owner can manage both; other roles refused server-side; prices stored in fils; RLS case for `services`.

## T3 · appointments + calendar

**Build**
- Table `appointments` (DOMAIN › Core entities + Appointment state machine). Revoke DELETE.
- Server functions: create, move, cancel, mark no-show; all validate state transitions with a pure function `nextStatus(current, action)` (unit-tested for every allowed and refused transition).
- Overlap check: a practitioner can't have two active appointments at the same time (enforce in the action; add a DB exclusion constraint only if simple with plain Postgres `btree_gist`, otherwise log it).
- Free-slot finder: pure function (working hours − appointments − buffer) → next N slots across practitioners. Unit tests including Amman timezone and slot boundaries.
- Calendar day view `/calendar` matching the canvas (`#artboard-Calendar`): one column per practitioner, block styles by state, now-line. Week view: simple, may be a list per day for MVP.
- New appointment dialog (`#artboard-NewAppointment`), opened by `N` and the top-bar button: patient search with "new patient with this number", service chips, 3 nearest slots + pick on calendar, note, WhatsApp reminder checkbox (stored only).
- Drag to move: optional; if skipped, provide a "move" action in the block menu and log it.

**Accept when** receptionist books, moves, cancels; doctor sees only own appointments where the grant is `own`; double booking refused; transition tests pass; RLS case.

## T4 · Today screen

**Build** the reception home (`#artboard-Main`, DESIGN › Reception home screen) replacing the placeholder:
- Visual summary row: segmented bar by state, longest wait (amber over 15 min), first free slot, collected today (0 until T5, then real).
- Four flow columns from today's appointments; forward actions: وصل (arrived) → استدعاء (call in) → إنهاء الجلسة (end session) → تحصيل (opens T5 dialog, or disabled with a tooltip until T5).
- Doctor timeline strip.
- Doctors see their own day.
- Full page reload not needed; use server actions + `router.refresh()`.

**Accept when** a full day can be walked through in the browser in Arabic; waiting minutes compute from `arrived_at`; role checks on every action.

## T5 · billing

**Build**
- Tables `invoices`, `invoice_items`, `payments`, `cash_boxes` (DOMAIN). Revoke DELETE on all.
- Completing a visit (T4 "end session") creates or extends the open invoice from the service price.
- Collect payment dialog (`#artboard-CollectPayment`): previous balance toggle, discount within the member's limit (`can(…, { percent })`), method, received/change, partial payment.
- Patient balance in the side panel. Cash box for today: totals by method, counted cash, close (audited).
- Pure money functions with tests: totals, discount rounding (integer fils), change.

**Accept when** discount over limit is refused server-side (test); a partial payment leaves the right balance; cash box closes once per branch per day; RLS cases.

## T6 · clinical notes, tests and files

**Build**
- Tables `visits`, `clinical_notes`, `orders`, `files` (DOMAIN). Revoke DELETE.
- Notes on the full record (`#artboard-PatientRecord`): free text per visit, sign/lock, amendments as new rows.
- Tests/orders: requested → result uploaded → reviewed; overdue shows amber.
- Files: add MinIO to `docker-compose.yml`, S3 client in `src/server/storage/`, signed upload and download URLs (ARCHITECTURE › Files), image compression in the browser. Receptionist may upload test results but not view them (`orders.results` = `upload_only`).
- Audit every view and change.

**Accept when** receptionist can't read notes (server test); doctor with `own` scope only reads own patients' notes; file download requires permission and writes an audit row; RLS cases.

## T7 · manual WhatsApp reminders + jobs

**Build**
- pg-boss started from `src/instrumentation.ts` (ARCHITECTURE › Jobs). A daily job builds tomorrow's reminder list.
- Table `messages` (DOMAIN). "Reminders to send" list on Today: each row opens a `wa.me` link with a pre-filled Arabic message (numeric date, 12-hour time with ص/م), then marks `sent_manual`.
- Template text lives in `messages/*.json`, with variables.
- No Meta API code in this task.

**Accept when** the list shows tomorrow's confirmed and unconfirmed appointments; links open with the right phone and text; RLS case for `messages`.

---

## Later (do not start unattended)

Dental tooth chart and treatment plan, physio pack, finance month, setup wizard and theming, invites/password reset (needs Resend), online booking, super-admin, deployment. These need owner decisions or external accounts. **They are now planned in `docs/MVP-COMPLETION-PLAN.md`.**

Not MVP at all: **automated WhatsApp** (Embedded Signup, coexistence, webhooks), moved to Phase 2 on 2026-11-29; manual reminders stay.

**Remembered for the physio pack (requested 2026-11-29, not started):** a **home exercise programme per patient**. Sketch so it isn't re-derived later: a per-clinic exercise library (name AR/EN, how-to steps, body region, default sets/reps/hold), seeded with common physio exercises; a patient's programme copies name and instructions at assignment (so library edits never rewrite what a patient was given) with sets, reps, hold, times per day, days per week and a note; exercises are stopped, never deleted; permission `chart.view_edit` (doctor and owner write, assistant read); a printable Arabic sheet and a WhatsApp send link (manual mode), audited; a tab on the patient record shown for physio clinics. Already named in PLAN.md §5.2 ("home exercise sheets sent by print/WhatsApp").

---

## Kickoff prompt (paste into a new Claude Code session in this folder)

```text
Work through docs/BUILD-QUEUE.md unattended, starting at the first task not marked done in its log.
Read CLAUDE.md and the docs it lists before writing code. Follow the queue's rules exactly:
one branch per task, never main, never push, done only when lint/typecheck/tests/build pass
and you've checked it in the browser in Arabic. When something isn't decided by the docs,
log the question in the queue's log and move to the next independent task instead of guessing.
Append to the log after every task. Stop when the queue is finished or everything left is blocked.
```

---

## Log

<!-- Agent: append one entry per task. Format:
### T# · name · branch feat/…
- Status: done | blocked | partial
- Built:
- Decisions made (and why):
- Skipped / questions for the owner:
-->

### T1 · patients · branch feat/t1-patients
- Status: done
- Built: `/patients` list (search by name or last-9-digit phone, newest first, 30 per page, allergy chip), new/edit patient dialog (tag inputs, consent, WhatsApp opt-in, duplicate-phone card with "open file"), side panel from the end side (header with call/WhatsApp, allergy strip, appointments placeholder, history section only with `clinical.view_edit`), owner-only soft delete. Logic in `src/features/patients/service.ts` (permission-checked, takes a tenant transaction), thin server actions, Zod schemas, `src/server/audit.ts` (`patient.view/create/update/delete`). `formatAge` and `formatFileNo` added to `format.ts`. Tests: service tests on real Postgres (file numbers incl. concurrent creates, duplicate phone with Arabic digits, search, pagination, accountant refused, owner-only delete, cross-clinic isolation, audit rows) and schema tests. No new table, so no new RLS case (existing `patients` cases still apply).
- Decisions made (and why):
  - File number = `max + 1` under `pg_advisory_xact_lock(hashtext(clinic_id))` so concurrent creates can't collide.
  - Duplicate phone blocks creation (no override), offers "open file". Soft-deleted patients don't count as duplicates.
  - Soft delete uses `settings.manage` (owner only) because DOMAIN has no patient-delete key. Add a key if the owner wants it separate.
  - Panel is `?p=<id>` on `/patients`; opening it writes the audit row during render (so a prefetch or refresh logs another view).
  - National ID accepts 5–20 letters/digits (passports included); the docs don't say. Balance block is hidden while there is no billing (DESIGN: hidden at zero).
  - Doctors see all patients on the list (`patients.manage` is full for doctors); "own patients" scoping applies to clinical data only.
- Skipped / questions for the owner: browser check done as receptionist in Arabic and once in `/en`; doctor and accountant paths covered by service tests only. Another session's dev server was on port 3000, so I used it. A leftover local fake patient «مريض اختبار» (file ١٠٤٤) exists in the dev DB.

### T2 · services and working hours · branch feat/t2-services
- Status: done
- Built: table `services` (migration `0004_services.sql`, RLS via `tenantIsolation()`, index starting with `clinic_id`), `/settings` index, `/settings/services` (list, add, edit, deactivate/activate, price typed in JD and stored as fils, duration 5–480 min, bookable-online flag), `/settings/hours` (seven weekdays, closed or up to two ranges, validated: HH:MM, end after start, no overlap) saved into `branches.working_hours` (closed days omitted). Shared `StaffGate` (`src/features/staff/staff-gate.tsx`) does host → session → membership → permission → shell for new pages. Dental services seeded idempotently. Audit: `settings.service.create/update/activate/deactivate`, `settings.hours.update`. Tests: schema, hours, service layer on real Postgres (owner works, every other role refused on read and write, clinic B isolated), plus a `services` case in `rls.test.ts`. Browser: receptionist refused (Arabic), owner list/add (٣٥٫٥٠٠ د.أ)/save hours in Arabic, list in `/en`.
- Decisions made (and why):
  - Owner-only through `settings.manage`, checked inside the service layer as well as the page.
  - No DELETE revoke on `services`: it is configuration, deactivated rather than deleted. Revisit if invoices should reference services immutably.
  - Hours editor edits the clinic's oldest branch (Basic has one branch); multi-branch selection waits for branch settings.
  - Per-practitioner hours override: not in MVP, as the queue says. **Later item:** practitioners follow branch hours.
- Skipped / questions for the owner: none blocking. Browser `type="time"` shows 12-hour AM/PM in the browser's own locale; a custom time picker would be needed to control that.

### T3 · appointments + calendar · branch feat/t3-appointments
- Status: done (drag-to-move skipped, see below)
- Built: table `appointments` (migrations `0005_appointments.sql` + `0006_appointments_constraints.sql`: DB exclusion constraint on practitioner + time range via `btree_gist`, check `ends_at > starts_at`, RLS, DELETE revoked). Pure, unit-tested logic: `nextStatus()` (every action × every status), `canMove`, `isUnconfirmed`, `findFreeSlots()` (working hours − busy − buffer, 15-min steps, distinct start times across practitioners, Amman wall-clock via `src/lib/tz.ts` using the tz database; tested with a DST zone). Service layer (`features/appointments/service.ts`): create, move (time and/or practitioner), cancel, no-show, day/range lists, patient search for booking, slot finder, with permission checks inside and audit rows (`appointment.create/move/cancel/no_show`, ids only). `/calendar`: day view (column per practitioner, hour grid, state styles, hatched closed hours, now-line, click a free spot to book there), week view as a list per day (Saturday first), day/week toggle and prev/today/next. New-appointment dialog (top-bar button and `N`): patient search with allergy chip, "new patient with this number" inline (name + consent), service chips with duration and price, three nearest slots, "pick another time", note, WhatsApp reminder checkbox (stored in `reminder_opt_in`). Appointment dialog from a block: move, cancel (with confirm), no-show, open file. Tests: 150 total pass, including appointments on real Postgres (double booking, back-to-back OK, DB backstop, cancel frees slot, doctor own-scope on book/move/list, assistant can book but not cancel, accountant refused, no-show timing, isolation, audit) and an `appointments` RLS case.
- Decisions made (and why):
  - Overlap is enforced twice: a friendly pre-check in the action and the exclusion constraint (it was simple with plain Postgres `btree_gist`, a standard contrib extension; Neon supports it). Cancelled and no-show free the slot; completed still blocks.
  - Moving keeps the status (a confirmed appointment stays confirmed); only `booked`/`confirmed` can be moved. Question for the owner: should a move reset to `booked` so the patient reconfirms?
  - "No-show" is refused before the start time (`too_early`). The "N minutes after start" clinic setting isn't defined yet.
  - Booking outside working hours is allowed (staff may override); only overlaps are refused. The free-slot finder itself respects hours.
  - Appointment duration comes from the service (`ends_at = start + duration`); moving keeps the duration.
  - Doctors (`own`) can only book, move and cancel for themselves and see only their column.
  - Uses the oldest branch (Basic = one branch). Buffer between appointments is a parameter of the finder; no setting or UI yet.
- Skipped / questions for the owner: drag-to-move not built; the block dialog has a "Move" action (date, time, doctor). Confirm/arrive/call-in/end-session actions arrive with T4 (the state machine is ready). The week view is a list, per the queue.

### T4 · Today screen · branch feat/t4-today
- Status: done
- Built: `/` for staff replaced the placeholder: segmented bar by state (قادمون / ينتظرون / عند الطبيب / انتهوا / لم يحضر), longest wait (amber over 15 min, from `arrived_at`), first free slot (shortest active service), collected today (0 until T5), four flow columns, forward actions وصل → استدعاء → إنهاء الجلسة (server actions + `router.refresh()`, stamping `arrived_at/started_at/ended_at`), doctor timeline strip with now-line, auto-refresh every minute while the tab is visible. Doctors see only their own day (same own-scope as the calendar). Pure `buildToday()`/`waitingMinutes()` unit-tested; flow transitions and role checks tested on real Postgres. `SegmentedBar` added to `components/ui`.
- Decisions made (and why):
  - Flow actions need `appointments.view_book` for write (doctors: own appointments); the matrix has no separate key.
  - Card actions are hidden until hover/focus except for the longest-waiting patient, and always visible on touch.
  - Until T5, completed visits are listed in للدفع with a disabled «تحصيل» and a tooltip.
  - No optimistic updates or undo toast (DESIGN mentions them); the queue asked for refresh only.
  - Accountants have no `view_book`, so their home shows the "no access" page until the cash box screen exists.
- Skipped / questions: none blocking.

### T5 · billing · branch feat/t5-billing
- Status: done
- Built: tables `invoices`, `invoice_items`, `payments`, `cash_boxes` (migrations `0007_billing.sql`, `0008_billing_revoke.sql`: RLS, DELETE revoked on all four, check constraints `total = subtotal − discount`, `paid ≤ total`, positive payments, one cash box per branch per day, one invoice item per visit). Ending a session (Today flow) now bills the visit: creates the patient's open invoice or extends it (idempotent). Pure money rules with tests (`money.ts`: percent discount rounded half-up in integer fils, change, oldest-first allocation, status after payment). Service (`features/billing/service.ts`): collect payment (discount limit enforced server-side, reason required, partial payments, refused once the day's box is closed), patient balance, cash box totals by method, close once with counted vs expected and the difference audited. UI: collect-payment dialog (visit line, previous-balance toggle, % discount with reason, method, amount now, received/change, partial → debt note), wired to «تحصيل» on Today (للدفع now means completed visits whose patient still owes) and to the patient side panel (balance block, hidden at zero); Today shows real «المحصّل اليوم» for cash-box roles; `/cashbox` page (totals by method, counted cash, close with confirm). Tests: 173 pass, including billing on real Postgres (discount over limit refused, partial pays, accountant/owner unlimited, doctor refused, cash box closes once, RLS and no hard delete) and an RLS case for all four tables.
- Decisions made (and why):
  - One open invoice per patient: later visits extend it. So "previous balance" means earlier visits on that invoice; the toggle switches the collected amount and the discount base between this visit only and the whole balance.
  - Discount = percentage of what is being collected, stored on the invoice (`discount_fils`); audited in `reason` as "N% = X fils: why" (the audit table has no amount column and the queue forbids changing existing tables).
  - Collect needs `payments.collect`; discount needs `payments.discount` within `discountLimitPct ?? role limit`; over the limit returns `discount_over_limit` (no write).
  - Payments are refused after the day's cash box is closed. Cash box day = Amman local date; one per branch (oldest branch).
  - `expected_cash` is stored only at close (computed from cash payments); before that it is computed live.
  - Package sessions (DOMAIN: use a session if an active package exists) are not built: packages come with the physio pack.
  - No tax split, JoFotara number or WhatsApp receipt yet (`TODO(legal)`: tax rule unconfirmed). Method `bank` exists in the model but not in the dialog.
  - After a payment the card leaves «للدفع» and its dialog unmounts, so there is no "done" screen; the summary total updates instead.
- Skipped / questions for the owner: print receipt and WhatsApp receipt (DESIGN); invoice void flow (owner only, with reason) not built; owner's top bar shows المالية instead of الصندوق, so the owner reaches `/cashbox` by URL only.

### T6 · clinical notes, tests and files · branch feat/t6-clinical
- Status: done (see "Skipped")
- Built: tables `visits`, `clinical_notes`, `files`, `orders` (migrations `0009_clinical.sql`, `0010_clinical_revoke.sql`: RLS, DELETE revoked, one visit per patient/practitioner/day, a DB trigger that rejects any UPDATE of a signed note). Service (`features/clinical/service.ts`): access = `clinical.view_edit` grant combined with the doctor's "own patients" scope (appointment or visit with them); notes (add draft to today's visit, edit as author, sign and lock, amend = new signed row pointing at the original); orders (request, upload result, review; overdue → amber via `isOverdue`); files (signed upload request with type allow-list and size caps, confirm after a storage HEAD size check, signed download ≤ 5 min only after `can()` + `file.view` audit row). `src/server/storage` (S3 client over the S3 API only, keys `clinics/{clinic}/patients/{patient}/{file}.{ext}`), browser-side image compression to ~2000px JPEG (X-rays untouched, larger cap). UI: full record `/patients/[id]` with tabs notes / tests / files (allergy strip on top), "open full record" in the side panel, and for roles with `orders.results` a "tests awaiting a result" block in the panel with an upload button (that is how the receptionist uploads). Audit: `clinical.note.create/update/sign/amend`, `order.create/review`, `file.upload`, `file.view`, `patient.record.view`. Tests: 190 total pass, including 14 on real Postgres (receptionist and accountant refused everywhere, doctor own-scope, assistant read-only, signed-note lock incl. raw SQL as the app role, amendments, upload limits and size-mismatch rejection, download refused for reception/other doctors + audit row, clinic isolation, no hard delete) and an RLS case for all four tables. Browser (Arabic + `/en`): created and signed a note, uploaded a 3000px PNG through a signed URL to S3Mock (stored as 2000×1333 JPEG, 20 KB), opened it through a signed download, audit rows verified.
- Decisions made (and why):
  - **New dependency** `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`: required to speak the S3 API (R2 in production); no other way to presign. **New env vars** `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (already listed in ARCHITECTURE), all optional so the app runs without files; locally they point at the docker service.
  - **MinIO could not be used**: its images are no longer pullable (Docker Hub says "pull access denied", quay.io 401). Local storage is Adobe **S3Mock** (`adobe/s3mock`, same S3 API, bucket `tebbak-dev`). `pnpm db:up` now starts Postgres and S3Mock; `scripts/create-bucket.ts` is idempotent. docker-compose and ARCHITECTURE mention MinIO; swap back if the owner prefers another store (Garage or SeaweedFS also pulled fine).
  - The receptionist can't view results or notes (no record page for her; `Access` message). She uploads through the patient panel's "tests awaiting a result" list, which shows test names and due dates only (needed to attach an upload; flagged as a judgement call).
  - A doctor becomes "owner" of a patient by having an appointment or a visit (writing a first note creates the visit).
  - Only the author edits or signs a draft; the owner can't sign someone else's note. Amendments are signed immediately.
  - Orders have no "scheduled" transition UI yet (status exists); results can be uploaded from `requested` or `scheduled`.
  - Storage quota per plan (25 GB) is not enforced yet; limits are per-file only.
  - This Mac runs Node 20; the AWS SDK warns that releases after Jan 2027 need Node ≥ 22 (the project targets Node 24 LTS).
- Skipped / questions for the owner: no thumbnails for images or PDFs in the files tab (list with an "open" button); no structured templates or `form_responses` UI; dental chart and treatment plan are explicitly later; the doctor-side "overdue" amber on the doctor's day (Today) isn't wired yet. The shared dev server on port 3000 was started before the new env vars, so file features there need a restart; I verified on my own temporary server on port 3001 (stopped afterwards).

### T7 · manual WhatsApp reminders + jobs · branch feat/t7-reminders
- Status: done
- Built: table `messages` (migration `0011_messages.sql`: RLS, one reminder per appointment and template, status `pending_manual` → `sent_manual`). **pg-boss 10** started from `src/instrumentation.ts` (Node runtime only; a failed start is logged and never breaks the web app). Its schema comes from a migration run as the owner role (`0012_pgboss.sql`, generated by `PgBoss.getConstructionPlans`), with grants to `app_user` and `pgboss.create_queue` made SECURITY DEFINER (`0013`+`0014`) so the app role needs no DDL rights. Daily job `reminders.daily` at 16:00 Asia/Amman builds tomorrow's reminders for every clinic in trial/active/past_due (read-only and later states are paused). The same idempotent builder runs when Today loads, so the list is right even if the job hasn't run. «تذكيرات للإرسال» on Today lists tomorrow's confirmed and unconfirmed appointments (patient must have WhatsApp opt-in and the booking's reminder box ticked); the green button opens `wa.me/<digits>?text=<Arabic message>` and marks it `sent_manual` (idempotent, audited as `reminder.sent_manual`, ids only). Message text lives in `messages/*.json › Reminders.template` with variables `{patient} {clinic} {doctor} {date} {time}`; numeric date, 12-hour time with ص/م. Doctors see only reminders of their own appointments; accountants none. No Meta API code. Tests: 201 total, including reminders on real Postgres (builder rules + idempotency, job skips read-only clinics, own-scope, sent_manual once + audit, isolation) and a real pg-boss run against the app role (queue, send, worker), plus an RLS case for `messages` and template tests. Browser (Arabic + `/en`): list with correct phone and text, tap marks sent, pg-boss schedule row present.
- Decisions made (and why):
  - **New dependency** `pg-boss`, required by ARCHITECTURE. Pinned to **v10** because v12 needs Node ≥ 22.12 and this Mac runs Node 20; v10 works on 20 and 24. Upgrade path: add a migration from `getMigrationPlans()` when bumping.
  - Patients always get the message in Arabic, whatever language the staff UI uses.
  - A new queue needs only code (create_queue is definer-run); dropping queues needs the owner role.
  - Reminders for a day are built on the previous day only; changing an appointment's time after its reminder was created doesn't rebuild it (the list filters by the appointment's current date, so a moved appointment shows on its new day only if the builder runs for that day).
  - 24-hour offset is fixed (`reminder_rules` table and per-clinic timing aren't built).
- Skipped / questions for the owner: moving or cancelling an appointment doesn't touch existing reminder rows (cancelled/arrived ones are simply filtered out of the list); `messages.sent_at/sent_by` are set only for manual sends. When Meta Cloud API arrives, `channel = 'api'` rows use the same table.

## Queue finished

T1–T7 are all done on separate branches (`feat/t1-patients` → … → `feat/t7-reminders`, each branched from the previous). Nothing was pushed or merged.

### Review pass · branch fix/review-pass
- Status: done
- Review findings fixed: (1) **read-only clinics could still write**: every mutating action now goes through one shared `runStaff` (`src/server/action.ts`, tested) that refuses writes when the clinic is read-only and shows a banner; the six copy-pasted action wrappers and six `ForbiddenError` classes are gone (one shared class). (2) **Fixed `+03:00` offset** for test due dates replaced by the tz database. (3) **Owner had no cash box link** and the accountant landed on a "no access" page: nav now gives everyone with `cashbox.manage` the cash box, and the accountant's home redirects there (tests added). (4) **No security headers**: added nosniff, referrer policy, X-Frame-Options, permissions policy and a CSP for framing/forms/base/object. (5) Small cleanups (duplicate `accept` attribute).
- Visual pass (Arabic, English, phone 375px): top bar was five rows on phones, now clinic + new appointment, scrolling nav, then the user and role; gutters 16px on phones (were 32px); dialogs are bottom sheets on phones; touch targets ≥ 44px on phones and touch screens (calendar blocks and tag chips opt out); patients list rows no longer squeeze names; stat values and cash box amounts no longer break «د.أ» onto a second line.
- Known, left alone: opening the patient panel is audited on every render (a refresh after an edit logs another view); a script-src CSP needs nonces; calendar columns scroll sideways on phones (the doctor's "my day" single-list phone view is still to design); no dark mode (not in the design).

### UI polish pass · unslop + ui-ux-pro-max
- Installed `unslop` (github.com/heydamir/unslop, CC BY 4.0, skill files only; its video scripts were not installed or run) into `~/.claude/skills/unslop` and added it to `~/.claude/CLAUDE.md` with the rule to run it beside ui-ux-pro-max. Direction: polish mode inside the existing brand (DESIGN.md wins over both skills): calm, exact, a little warm; no decoration added.
- Audit → fixes: (spacing/layout) one content container and one `PageHeader` on every screen instead of five different widths; patients and services as real tables with column headings; reminders as a 3-column grid (time, name and status, action) in a 3xl column; Today gets a visible header with the date, stat columns with hairline dividers; (type) Arabic scale shifted up one step, body 15px, line height 1.6; (details, from ui-ux-pro-max) pointer cursor on everything clickable and 150ms colour transitions with reduced-motion off-switch. Checked at 1280px and 375px in Arabic and English.
- Not changed: palette and brand colour, the calendar grid, dialog contents. Next candidates: the record page and settings index at desktop width, the calendar's phone layout.

### UI polish pass 2
- Settings index as two cards; working hours as a uniform grid (day, first range, second range) in a bordered card, with no duplicated branch name; the patient record is two columns (details rail with phone, sex, date of birth, age, then notes/tests/files) instead of one narrow column hugging the start edge; the calendar on phones is a single "my day" list (time, name, service, doctor, status), the hour grid stays for tablets and up. Checked at 1280px and 375px in Arabic.
- Still open: calendar grid text sizes on tablets, dark mode (not in the design), dialogs at tablet width.

### Redesign pass (unslop + ui-ux-pro-max)
- Direction (polish, but structural): product = clinic day management for reception and doctors; character = calm, exact, a little warm; world = the paper appointment book; moment = the doctors' schedule; signature = the black now-line (schedule and calendar). Rules taken from ui-ux-pro-max: reserve space while loading (shaped skeleton `PageSkeleton`), identical card spacing, hover feedback on clickable rows, safe-area padding on the fixed tab bar, text alternative for the schedule, empty states with a next step.
- Built: new app shell (sidebar on desktop, top bar + bottom tab bar on phones, inline line-icon set, no new dependency), `Card`, warm page background, Today redesigned as a dashboard (stats, schedule hero, Coming list, queue rail, reminders card), card surfaces across the other pages, shared `NewAppointment` instances answer only when visible (sidebar vs phone bar). Verified in Arabic and English at 1280px and 375px.
- Known: schedule blocks hide names when too narrow (names are in the hover title and the screen-reader list); the calendar grid still uses its own styling inside a card.

### Decisions and gaps closed · branch fix/gaps-and-ease
- Decisions taken: moving a confirmed appointment resets it to `booked` and re-opens its reminder; receptionist upload stays as built; local storage stays S3Mock; file previews open on demand (each view is an audited access), no thumbnails.
- Closed: patient panel audit once per person and patient per 10 minutes; plan storage limits (Basic 25 GB, Pro 100 GB; uploads refused, nothing deleted); invoice void (owner, reason, audited, from the panel); printable receipt page per payment with a WhatsApp link (payment dialog now ends on it); manual confirm (Today list and the calendar dialog); moving resets a sent reminder.
- Found while verifying and fixed: the sidebar linked to a finance page that doesn't exist (hidden until built); the patient panel never listed appointments; searching a partial local number with its leading 0 found nothing; services table scrolled sideways on phones (cards now); the Today schedule collapsed on phones.
- Added for ease of use: quick patient search in the sidebar (`/` focuses it, Enter opens the first result), confirm buttons, receipts.
- Verified in the browser: full visit flow (confirm → arrived → call in → end → collect → receipt → void), Arabic and English, desktop and phone, on Today, calendar, patients and panel, record, cash box, services, hours, receipt. Tests: 217.
- Still open, as before: the "Later" list, Playwright e2e, script-src CSP.

### Calendar month view and roomier timelines · branch feat/calendar-month
- Added the **month view** (`?view=month`): previous/next month, count and first three appointments per day (dots on phones), closed days hatched, today highlighted, tap a day to open it; helpers `addMonths`/`daysInMonth` tested. Doctors still see only their own appointments.
- **Timelines un-crowded:** Today's schedule now uses a fixed 104px per hour (opening hours only, not a fixed 8 to 6), scrolls sideways inside its card, opens centred on the now-line, pins the doctor column and shows names and times in blocks wide enough to hold them; the calendar day grid went from 72 to 108px per hour with clearer hour labels, half-hour lines and taller minimum blocks. Checked at 1280px, tablet width and 375px in Arabic, and the month view in English.

### Hover cards · branch feat/hover-cards
- Added one shared `HoverCard` and two contents: an appointment card (patient, file no., allergy, time range, service and duration, doctor, status with unconfirmed or waiting minutes, note) and a day card for the month view (date, count per state, every appointment in order). Wired into month cells, Today schedule blocks (tap on touch) and day-grid blocks (the tap still opens the full dialog). Same data and permissions as the dialog; doctors only see their own appointments. Tested: placement maths (unit), and in the browser hover, Escape, outside tap, touch tap and English.
- Note: the browser tool's own `hover` action navigated instead of hovering, so hover was driven with dispatched pointer events; worth one manual hover with a real mouse.
