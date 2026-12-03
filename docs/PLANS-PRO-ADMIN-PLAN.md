# Plan: plan details, clinic icons, admin reports, custom roles, doctor shares and the Pro features

Written 2026-12-03 from the code as it is on `main` (after PR #9). Updated 2026-12-03: custom roles and doctor shares are in **every plan** (owner's decision); Pro keeps more seats, storage and branches, cross-branch reports and custom WhatsApp text. **All seven phases are built and live** (PR #10–#16). Each phase ships as its own pull
request through CI, the `production` approval and a check on the live site, the same way PR #6–#9 did.

## Where things stand (checked in the code)

| Area | Today |
|---|---|
| Plans | `Plan = "basic" \| "pro" \| "custom"` on `clinics.plan`. Seats (`practitionerLimit`: 3 / 8 / none, plus bought extras) and storage (25 / 100 GB / override) are **enforced** (`team/service.ts`, `clinical/service.ts`, `finance/service.ts`). Prices exist only in `suggestedAmountFils` (20 / 39 JD a month). |
| New-clinic form | The plan is a bare dropdown («Basic / Pro / Custom»): no price, seats, storage or features shown. |
| Pro-only features | Listed in DOMAIN › Plans (custom roles, doctor shares, cross-branch reports, custom WhatsApp templates, 3 branches) but **none is built**, so Pro gives only more seats and storage. |
| Branches | Schema is ready: `branches` table, `branch_id` on appointments, rooms/blocks and invoices, `members.branch_ids`. The app always uses one branch (`settings/service.ts`: "the oldest is edited until branch settings exist"). |
| Roles | Five fixed roles and a code-only matrix (`server/permissions/matrix.ts`); only the discount limit can be changed per member. |
| Doctor shares | `practitioner_shares` is named in DOMAIN but has no table or code. |
| WhatsApp text | One reminder text per language in `messages/*.json` (manual `wa.me` mode). |
| Icons | Tab icon, home-screen icon and the installed app's name are TebbDesk's for every clinic. The clinic logo (PNG, JPEG or WebP in R2, `clinics.logo_key`) shows only inside the app. |
| Super-admin | Clinic list (status counts, plan, seats, storage, last activity, renewal) and a clinic page (subscription, payments, limits, team, support access). No reports page, no revenue totals, no usage per clinic, no owner phone. |

## Decisions I need from you

Each has a default I will use if you don't answer.

1. **Plan contents.** Decided: custom roles and doctor shares are in every plan. Default for the rest: Basic 20 JD/mo, 1 branch, 3 practitioners, 25 GB; Pro 39 JD/mo, 3 branches, 8 practitioners, 100 GB, cross-branch reports and custom WhatsApp text; Custom by quote. DOMAIN › Plans and the landing page change with it.
2. **Extra branch price.** Default: 12 JD/month per branch above the plan's 3 (DOMAIN).
3. **Downgrade from Pro to Basic.** Default: nothing is deleted. Extra branches turn read-only and custom WhatsApp text falls back to the default (custom roles and shares are unaffected, they are in every plan). The owner sees what stopped and why.
4. **Doctor share basis.** Default: a percentage of money *collected* for that practitioner's services in a month, after discounts, excluding voided and refunded payments; packages count per session used. Per service overrides allowed. A report, not a payout system.
5. **Custom roles.** Default: built on top of one of the five base roles ("start from Receptionist"), owner role stays fixed and at least one owner always remains.

## Phase 1 · Plan catalogue and plan details (S, ~2 days)

One source of truth for what each plan includes, used everywhere.

- `src/features/subscription/catalog.ts` (built 2026-12-03, with `FEATURE_LIVE` so cards say "coming soon" until a feature ships): per plan the monthly and yearly price (fils), seats, branches, storage and a feature list
  (`custom_roles` and `doctor_shares` on in every plan; `multi_branch`, `cross_branch_reports`, `custom_whatsapp_text` on Pro and custom). `practitionerLimit`,
  `storageLimit` and `suggestedAmountFils` read from it, so the numbers can't drift.
- `hasFeature(clinic, feature)` for the server; every Pro action and page calls it, and a refusal returns `plan_required`
  with a translated "available on Pro" message. Hiding a button is never the only check.
- **New-clinic form:** three plan cards instead of the dropdown, each with its price, seats, branches, storage and
  features, the chosen one highlighted; the custom plan shows "set limits after creating".
- **Clinic page (admin):** a "Plan" card: what is included, usage against each limit, the features in use.
- **Owner's view:** Settings › Plan in the clinic: the plan, usage bars for seats, storage and branches, what Pro adds, and
  "contact TebbDesk to upgrade" (WhatsApp link to the sales number). An upgrade notice appears where a limit or Pro feature
  is hit.
- Tests: catalogue matches DOMAIN, `hasFeature` per plan, limits read from the catalogue, the refusals.
- Docs: DOMAIN › Plans points to the catalogue; DESIGN screen index; landing page prices checked.

## Phase 2 · The clinic's own icon and installed app (M, ~2 days)

- On a clinic address, `/icon`, `/apple-icon`, `/icons/192|512|maskable` and `/manifest.webmanifest` are built per clinic:
  the clinic logo centred on white (rounded for the tab icon, padded for the maskable one), the app name is the clinic name
  (Arabic or English by the page language), the theme colour is the clinic's colour. No logo, or the admin and root
  addresses, keep TebbDesk's icon.
- The logo is read from R2 on the server (never a public bucket URL), resized by `ImageResponse`, and cached by
  `logo_key` so a new logo shows at once and an unchanged one is not re-read. Booking pages use the same icon.
- The login page and the PWA install prompt use the clinic name.
- Tests: manifest per host, fallback without a logo, a changed logo changes the icon URL, a clinic can't read another
  clinic's logo (host decides, never a parameter).

## Phase 3 · Super-admin reports and full clinic information (M, ~3 days)

- **Reports page** (`admin.app.tebbdesk.com/reports`, linked in the console menu):
  - Money: collected per month (last 12), monthly recurring revenue from active paid plans, yearly vs monthly split.
  - Clinics: active, on trial, behind on payment, suspended; new per month; trials ending and renewals due in the next
    30 days (with links); clinics that stopped being used (no activity for 14 days).
  - Usage across clinics: appointments booked, online bookings, reminders sent, storage used, per plan.
  - CSV download of the clinic list with these figures.
- **Clinic page additions:** owner contact (phone and email; new columns, filled in the new-clinic form), usage for the
  last 30 days (appointments, new patients, active staff, last sign-in, online bookings, reminders), storage trend,
  specialty pack, and the audit of platform actions on that clinic.
- Counts only from tenant tables: the platform role keeps its column-level grants (no patient names, notes or amounts per
  patient), widened only by the count columns this needs, in a grants migration with an RLS test.
- Tests: figures on seeded data, the platform role still can't read patient rows, renewal and trial lists by date (Amman).

## Phase 4 · Roles, shares and the Pro features

4b (custom roles) and the doctor shares in 4d are in **every plan**; 4a, 4c and the cross-branch reports in 4d are Pro.
Order inside the phase: 4a and 4b are independent; 4c depends on nothing; the cross-branch part of 4d needs 4c.

### 4a · Custom WhatsApp reminder text, Pro (S, ~2 days)

- Settings › Reminders (Pro): edit the reminder text per language, with the allowed placeholders (patient name, clinic,
  date, time, practitioner, address) inserted as chips, a live preview with sample data and the character count.
- Validated on the server: only known placeholders, length limit, no links except the clinic's booking link. Stored per
  clinic; the default text applies to Basic and after a downgrade.
- Manual `wa.me` mode uses it today. When the WhatsApp Cloud API arrives (Phase 2 of the product), these become templates
  submitted to Meta for approval; noted in ARCHITECTURE.
- Tests: placeholder validation, fallback, Arabic numerals in the preview.

### 4b · Custom roles, every plan (L, ~5 days)

- Table `clinic_roles` (clinic_id, name ar/en, base role, grants as JSON, created_by, timestamps) with RLS and an isolation
  test; `members.custom_role_id` (nullable). `can()` uses the custom grants when set, otherwise the base matrix.
- Settings › Roles (owner, every plan): list of roles, "new role from…", a grid of the 12 permissions with the levels each
  allows (full, own, read, upload only, discount limit), who has the role.
- Guard rails: the owner role can't be edited or removed; roles that can manage the team, settings or finance require
  two-step login (extends `two-factor.ts`); a role in use can't be deleted; every change is audited.
- Tests: `can()` with custom grants for every permission key, the guard rails, isolation.

### 4c · Multiple branches, Pro (L, ~6–8 days)

- Settings › Branches (owner): add, rename, address, phone, working hours and rooms per branch, up to the plan's limit
  (Basic 1, Pro 3 plus bought extras, custom by the admin), archive instead of delete.
- A branch switcher in the shell for members assigned to more than one branch (`members.branch_ids`); the choice is
  remembered per person. Calendar, Today, rooms, cash box and invoices follow the selected branch; patients stay
  clinic-wide.
- Team: assign members to branches; practitioners' hours per branch.
- Online booking: the patient picks the branch first when there is more than one.
- Admin: buy extra branches on the clinic page (like extra seats).
- Migration: backfill is not needed (every row already has the first branch's id); tests that a member sees only their
  branches' appointments and cash box, and RLS isolation per clinic is unchanged.

### 4d · Doctor shares (every plan) and cross-branch reports (Pro) (M, ~4 days)

- Table `practitioner_shares` (clinic_id, member_id, share_pct, optional service_id, effective_from) with RLS, isolation
  test and no hard delete (financial).
- Finance › Shares (owner, every plan): each practitioner's collected amount and share for a month, per service, with CSV; the
  doctor's own income page shows their own share only (`own` grant).
- Cross-branch reports (owner, Pro with more than one branch): the finance month and reports split and compared by branch,
  plus a total.
- Tests: share maths in fils (rounding once per line), voids and refunds excluded, effective dates, `own` scope.

## Release steps for every phase

1. Branch, build, then format, lint, typecheck, unit and database tests, and the full Playwright suite in Arabic and English
   locally (Colima + `pnpm db:up`).
2. Migrations are additive and backward compatible (they run before the new code goes live).
3. PR with the reason for any new dependency; CI green; merge; approve `production`; Render live.
4. Check on production: the new pages load on the app, admin and a clinic address; the gated features refuse on Basic;
   the icons and manifest per host; the admin reports against a known clinic.
5. Update DOMAIN, DESIGN, ARCHITECTURE, RUNBOOK where they change, tick `docs/TRACKER.md`, and add a row to the PLAN
   decisions log.

## Estimate and order

| Order | Phase | Size | Why here |
|---|---|---|---|
| 1 | Plan catalogue and details | S | Everything else gates on it |
| 2 | Clinic icons | M | Visible to every clinic, independent |
| 3 | Admin reports | M | Needed to run the business, independent |
| 4 | Custom WhatsApp text (Pro) | S | Smallest Pro feature, gives Pro real value early |
| 5 | Custom roles (every plan) | L | Self-contained |
| 6 | Multiple branches (Pro) | L | Largest; touches calendar, cash box, booking |
| 7 | Doctor shares (every plan) and cross-branch reports (Pro) | M | Cross-branch needs branches |

About 4–5 weeks of work in total at the pace of the last milestones. Until phase 6 ships, the landing page and the plan
cards should describe Pro by what is live, so no clinic pays for a feature that isn't there.

## Not in this plan

Automated WhatsApp (Cloud API), automatic subscription billing, the invoice tax line (accountant), the legal pages (lawyer)
and the export cleanup job are tracked in `docs/TRACKER.md` and `docs/MVP-COMPLETION-PLAN.md`.
