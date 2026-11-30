import { expect, test } from "@playwright/test";
import { localeOf, msg, url } from "./helpers";

test("reception books an appointment from the first free slot", async ({ page }, info) => {
  const locale = localeOf(info);
  await page.goto(url(locale, "/"));
  await page
    .getByRole("button", { name: msg(locale, "Appointments.new.button") })
    .first()
    .click();
  const dialog = page.getByRole("dialog", { name: msg(locale, "Appointments.new.title") });
  await expect(dialog).toBeVisible();

  await dialog.getByRole("textbox", { name: msg(locale, "Appointments.new.patient") }).fill("ليث");
  await dialog.getByRole("button", { name: /ليث العمري/ }).click();
  await dialog.getByRole("button", { name: /^(فحص|Exam)/ }).click();
  const slots = dialog.getByRole("region", { name: msg(locale, "Appointments.new.time") });
  const first = slots.locator("button[aria-pressed]").first();
  await expect(first).toBeVisible();
  const label = (await first.textContent())?.trim();
  expect(label).toBeTruthy();
  await first.click();
  await dialog.getByRole("button", { name: msg(locale, "Appointments.new.book") }).click();
  await expect(dialog).toBeHidden();
});
