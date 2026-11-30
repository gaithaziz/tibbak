import { expect, test } from "@playwright/test";
import { localeOf, msg, url } from "./helpers";

const tomorrow = () => {
  const d = new Date(Date.now() + 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Amman" }).format(d);
};

test("tomorrow's appointment shows in the reminder list and sending it by WhatsApp marks it sent", async ({
  page,
  context,
}, info) => {
  const locale = localeOf(info);
  await page.goto(url(locale, "/"));

  // Book tomorrow at a custom time so the reminder list has something for sure.
  await page
    .getByRole("button", { name: msg(locale, "Appointments.new.button") })
    .first()
    .click();
  const dialog = page.getByRole("dialog", { name: msg(locale, "Appointments.new.title") });
  await dialog.getByRole("textbox", { name: msg(locale, "Appointments.new.patient") }).fill("سارة");
  await dialog.getByRole("button", { name: /سارة خليل/ }).click();
  await dialog.getByRole("button", { name: /^(فحص|Exam)/ }).click();
  await dialog.getByRole("button", { name: msg(locale, "Appointments.new.pickOther") }).click();
  await dialog
    .getByRole("textbox", { name: msg(locale, "Appointments.new.date"), exact: true })
    .fill(tomorrow());
  await dialog
    .getByRole("textbox", { name: msg(locale, "Appointments.new.clock"), exact: true })
    .fill(
      `${10 + Math.floor(Math.random() * 12)}:${String(Math.floor(Math.random() * 60)).padStart(2, "0")}`,
    );
  await dialog.getByRole("button", { name: msg(locale, "Appointments.new.book") }).click();
  await expect(dialog).toBeHidden();

  await page.reload();
  const reminders = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: msg(locale, "Reminders.title") }) });
  const row = reminders.getByRole("listitem").filter({ hasText: "سارة خليل" }).first();
  await expect(row).toBeVisible();
  const send = row.getByRole("link", { name: msg(locale, "Reminders.send") });
  await expect(send).toHaveAttribute("href", /^https:\/\/wa\.me\/962\d+\?text=/);
  const popup = context.waitForEvent("page");
  await send.click();
  await (await popup).close();
  await expect(row.getByText(msg(locale, "Reminders.sent"))).toBeVisible();
});
