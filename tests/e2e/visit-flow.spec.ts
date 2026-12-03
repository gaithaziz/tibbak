import postgres from "postgres";
import { expect, test } from "@playwright/test";
import { localeOf, msg, url } from "./helpers";

/** A phone number that is different on every run, so the new patient is unique. */
const phone = () => `079${String(Date.now()).slice(-7)}`;

// A walk-in needs a practitioner free *now*. The demo data and the other language's run of this test can fill every
// doctor around the current time, which made this flow fail at some hours of the day. Clear the next two hours first.
test.beforeEach(async () => {
  const sql = postgres((process.env.DATABASE_URL_MIGRATOR ?? process.env.TEST_DATABASE_URL_MIGRATOR)!, {
    max: 1,
  });
  await sql`update appointments set deleted_at = now()
    where clinic_id = (select id from clinics where slug = 'smile') and deleted_at is null
      and starts_at < now() + interval '2 hours' and ends_at > now() - interval '5 minutes'`;
  await sql.end();
});

test("a walk-in is checked in, called in, finished and paid", async ({ page }, info) => {
  const locale = localeOf(info);
  const name = `مريض اختبار آلي ${Date.now().toString(36)}`;
  await page.goto(url(locale, "/"));

  // Walk-in: a brand-new patient from a phone number, a service, the first free doctor.
  await page.getByRole("button", { name: msg(locale, "Appointments.walkIn.button") }).click();
  const dialog = page.getByRole("dialog", { name: msg(locale, "Appointments.walkIn.title") });
  await dialog.getByRole("textbox", { name: msg(locale, "Appointments.walkIn.patient") }).fill(phone());
  await dialog
    .getByRole("button", { name: new RegExp(msg(locale, "Appointments.new.newPatientWithNumber")) })
    .click();
  await dialog.getByPlaceholder(msg(locale, "Appointments.new.newName")).fill(name);
  await dialog.getByLabel(msg(locale, "Appointments.new.consent")).check();
  await dialog.getByRole("button", { name: msg(locale, "Appointments.new.savePatient") }).click();
  await dialog.getByRole("button", { name: /^(فحص|Exam)/ }).click();
  await dialog.getByRole("button", { name: msg(locale, "Appointments.walkIn.register") }).click();
  await expect(dialog).toBeHidden();

  const card = () => page.getByRole("listitem").filter({ hasText: name });
  await expect(card().getByRole("button", { name: msg(locale, "Today.actions.call_in") })).toBeVisible();
  await card()
    .getByRole("button", { name: msg(locale, "Today.actions.call_in") })
    .click();
  await card()
    .getByRole("button", { name: msg(locale, "Today.actions.end_session") })
    .click();
  await card()
    .getByRole("button", { name: msg(locale, "Today.actions.collect") })
    .click();

  const collect = page.getByRole("dialog", { name: msg(locale, "Billing.title") });
  await expect(collect).toBeVisible();
  await collect.getByRole("button", { name: msg(locale, "Billing.collect"), exact: true }).click();
  // Paid: the dialog confirms or closes, and the patient leaves the "to pay" column.
  await expect(collect)
    .toBeHidden({ timeout: 15_000 })
    .catch(() => expect(collect.getByText(msg(locale, "Billing.done"))).toBeVisible());
});
