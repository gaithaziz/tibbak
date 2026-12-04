# Demo data

Fake clinics for checking every screen and case. All names, phones and records are invented
(`scripts/seed-demo.ts`). Never put real data in them.

## What is in it

One clinic per specialty pack, slug `demo-<pack>` (`demo-dental`, `demo-physio`, `demo-speech-ot`, …), plus three
that show the subscription states on the super-admin console: `demo-lapsed` (read-only), `demo-paused` (suspended)
and `demo-archived`. Among the specialty clinics, two renew inside the 14-day window and one has never paid.

Each specialty clinic has:

- **Staff:** owner and doctor (both practitioners), assistant, receptionist, accountant.
- **36 patients:** children for pediatrics and speech, women for OB/GYN; some with allergies, conditions, medicines
  or an English name.
- **Calendar:** three weeks back to two weeks ahead in every state (completed, no-show, cancelled, booked,
  confirmed, and today arrived, in session and done), some booked online.
- **Money:**
  - visits paid, part-paid and unpaid, plus one invoice voided with a reason;
  - yesterday's cash box closed with a small difference;
  - rent and salary as monthly bills, expenses, and debts both ways (one overdue and part-paid).
- **Records (the first eight patients, file numbers 1001–1008):**
  - notes: signed, corrected, today's draft, and one removed with a reason;
  - every form of the pack, signed, corrected, or as a draft;
  - tests: overdue, upcoming, a result waiting for review, a reviewed one;
  - prescriptions, current and voided.
- **Pack widgets:**
  - teeth with lab work in every state and X-rays (dental);
  - treatment plans with done and cancelled items;
  - body findings, active and resolved;
  - before and after photos;
  - exercises, current and stopped (physio);
  - six weeks of improving readings (physio Progress tab);
  - session packages (physio).

The three status clinics are small (8 patients, a week of calendar, no records).

## Local

```bash
pnpm db:seed-demo           # adds the demo clinics that don't exist yet
pnpm db:seed-demo --reset   # deletes every demo-… clinic and its staff accounts, then seeds again
```

Open `http://demo-<pack>.localhost:3000` and sign in as `<role>@demo-<pack>.test`. The role is `owner`, `doctor`,
`assistant`, `reception` or `accounts`, and the password is the local demo password in `scripts/seed.ts`. Owners
must set up two-step login first, so use the doctor or receptionist for quick checks. Files and photos are
stored in the local S3Mock.

## Production

GitHub → Actions → **Seed demo clinics** → Run workflow (tick *reset* to rebuild), then approve the `production`
environment. The job runs the same script as the owner role, with the owner URL kept in GitHub secrets.

- **No passwords.** The demo staff have no password. Enter a clinic from the super-admin console with a support
  visit (edit mode to try changes). To try another role, give that staff member a one-time password from the
  clinic's page in the console.
- **Files and photos** are added only when these GitHub secrets exist: `PRODUCTION_S3_ENDPOINT`,
  `PRODUCTION_S3_BUCKET`, `PRODUCTION_S3_ACCESS_KEY_ID`, `PRODUCTION_S3_SECRET_ACCESS_KEY`. Use the same R2 bucket
  and keys as the web service. Without them, the demo clinics have everything except files and photos.
- **What they count towards:** the console counts the demo clinics like real ones (clinics, renewals, reports). To
  remove them, archive them in the console. Or run the workflow once with *reset*, then archive what it re-created.
- **Reset** deletes only clinics whose slug starts with `demo-` and the `@demo-….test` accounts. It turns each
  table's triggers off for the delete, inside one transaction, because signed demo notes and forms are locked.
  Files already in storage stay there as orphans; they are tiny.
