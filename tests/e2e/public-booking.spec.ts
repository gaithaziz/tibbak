import postgres from "postgres";
import { expect, test } from "@playwright/test";
import { localeOf, msg, url } from "./helpers";

const phone = () => `079${String(Date.now() + 7).slice(-7)}`;

test.beforeAll(async () => {
  // Online booking is a clinic setting; switch it on for the demo clinic (the owner does this in Settings).
  const sql = postgres((process.env.DATABASE_URL_MIGRATOR ?? process.env.TEST_DATABASE_URL_MIGRATOR)!, {
    max: 1,
  });
  await sql`update clinics set settings = jsonb_set(coalesce(settings, '{}'::jsonb), '{booking}', '{"enabled": true, "requireApproval": true}'::jsonb) where slug = 'smile'`;
  await sql.end();
});

test.use({ storageState: { cookies: [], origins: [] } });

test("a patient books without an account, and reception approves it", async ({ page, browser }, info) => {
  const locale = localeOf(info);
  const name = `حجز إلكتروني ${Date.now().toString(36)}`;

  // The public page: no sign-in.
  await page.goto(url(locale, "/book"));
  await page.getByRole("button", { name: /^(فحص|Exam)/ }).click();
  const days = page.getByRole("listbox", { name: msg(locale, "Book.pickDay") });
  await expect(days.getByRole("option").first()).toBeVisible();
  // Tomorrow's grid is full-day; pick the second day to stay clear of today's notice window.
  await days.getByRole("option").nth(1).click();
  const times = page.getByRole("listbox", { name: msg(locale, "Book.pickTime") });
  await expect(times.getByRole("option").first()).toBeVisible();
  await times.getByRole("option", { disabled: false }).first().click();

  await page.getByRole("textbox", { name: msg(locale, "Book.name"), exact: true }).fill(name);
  await page.getByRole("textbox", { name: msg(locale, "Book.phone"), exact: true }).fill(phone());
  await page.getByLabel(msg(locale, "Book.consent")).check();
  const confirm = page.getByRole("button", { name: msg(locale, "Book.confirm") });
  await expect(confirm).toBeEnabled({ timeout: 30_000 }); // waits for Turnstile's test widget
  await confirm.click();

  await expect(page).toHaveURL(/\/book\/manage\/[\w-]{20,}$/);
  await expect(page.getByRole("heading", { name: msg(locale, "Book.manage.heading.pending") })).toBeVisible();
  const manageUrl = page.url();

  // Reception sees it under "awaiting approval" and approves.
  const staff = await browser.newContext({
    locale: info.project.use.locale,
    storageState: "tests/e2e/.auth/reception.json",
  });
  const reception = await staff.newPage();
  await reception.goto(url(locale, "/"));
  const card = reception.getByRole("region", { name: msg(locale, "Booking.approvals.title") });
  const row = card.getByRole("listitem").filter({ hasText: name });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: msg(locale, "Booking.approvals.approve") }).click();
  await expect(row).toBeHidden();
  await staff.close();

  await page.goto(manageUrl);
  await expect(
    page.getByRole("heading", { name: msg(locale, "Book.manage.heading.confirmed") }),
  ).toBeVisible();

  // The patient can still cancel from their link.
  await page.getByRole("button", { name: msg(locale, "Book.manage.cancel") }).click();
  await page.getByRole("button", { name: msg(locale, "Book.manage.confirmCancel") }).click();
  await expect(
    page.getByRole("heading", { name: msg(locale, "Book.manage.heading.cancelled") }),
  ).toBeVisible();
});
