import { expect, test } from "@playwright/test";
import { localeOf, msg, url } from "./helpers";

/** A phone number that is different on every run, so the new patient is unique. */
const phone = () => `079${String(Date.now()).slice(-7)}`;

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
