import postgres from "postgres";
import { expect, test, type Page } from "@playwright/test";
import { financeChartsAndPlans } from "./finance-plans";
import { localeOf, msg, PASSWORD, totp, url, type Locale } from "./helpers";

// The owner signs in with two-step login, so this file starts from a clean browser and a not-yet-enrolled owner.
test.use({ storageState: { cookies: [], origins: [] } });

const phone = () => `079${String(Date.now()).slice(-7)}`;

test.beforeAll(async () => {
  const sql = postgres((process.env.DATABASE_URL_MIGRATOR ?? process.env.TEST_DATABASE_URL_MIGRATOR)!, {
    max: 1,
  });
  await sql`delete from two_factors where user_id in (select id from users where email = 'heba@smile.test')`;
  await sql`update users set two_factor_enabled = false where email = 'heba@smile.test'`;
  await sql`delete from sessions where user_id in (select id from users where email = 'heba@smile.test')`;
  // Sign-in is limited to 5 a minute per address and this suite signs in often: start each file with a clean count.
  await sql`delete from rate_limits`;
  // A walk-in needs a practitioner free now (see visit-flow.spec).
  await sql`update appointments set deleted_at = now()
    where clinic_id = (select id from clinics where slug = 'smile') and deleted_at is null
      and starts_at < now() + interval '2 hours' and ends_at > now() - interval '5 minutes'`;
  await sql.end();
});

async function signInAsOwner(page: Page, locale: Locale) {
  await page.goto(url(locale, "/login"));
  await page.getByLabel(msg(locale, "Login.email")).fill("heba@smile.test");
  await page.getByLabel(msg(locale, "Login.password")).fill(PASSWORD);
  await page.getByRole("button", { name: msg(locale, "Login.submit") }).click();
  await page.getByLabel(msg(locale, "Security.confirmPassword")).fill(PASSWORD);
  await page.getByRole("button", { name: msg(locale, "Security.start") }).click();
  const secret = (
    await page
      .locator("p, div, span, code")
      .filter({ hasText: /^[A-Z2-7 ]{32,}$/ })
      .first()
      .textContent()
  )?.trim();
  expect(secret).toBeTruthy();
  await page.getByLabel(msg(locale, "Security.codeTitle")).fill(totp(secret!));
  await page.getByRole("button", { name: msg(locale, "Security.verify") }).click();
  await page.getByLabel(msg(locale, "Security.savedConfirm")).check();
  await page.getByRole("button", { name: msg(locale, "Security.finish") }).click();
}

/** A walk-in is registered, seen and paid in full; ends on the receipt page. */
async function walkInAndPay(page: Page, locale: Locale) {
  const name = `مريض حذف إيصال ${Date.now().toString(36)}`;
  await page.goto(url(locale, "/"));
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
  for (const action of ["call_in", "end_session", "collect"])
    await card()
      .getByRole("button", { name: msg(locale, `Today.actions.${action}`) })
      .click();
  const collect = page.getByRole("dialog", { name: msg(locale, "Billing.title") });
  await collect.locator('button[type="submit"]').click();
  await expect(collect).toBeHidden({ timeout: 15_000 });
  await expect(page).toHaveURL(/\/receipts\//);
  return name;
}

async function deleteFromReceipt(page: Page, locale: Locale, optionKey: "reopen" | "withBill") {
  await page.getByRole("button", { name: msg(locale, "Billing.deleteReceipt.start") }).click();
  await page.getByRole("radio", { name: msg(locale, `Billing.deleteReceipt.${optionKey}`) }).check();
  await page.getByLabel(msg(locale, "Billing.deleteReceipt.reason")).fill("اختبار آلي");
  await page.getByRole("button", { name: msg(locale, "Billing.deleteReceipt.confirm") }).click();
  // The receipt page is gone: the owner lands on the patient's panel.
  await expect(page).toHaveURL(/\/patients\?p=/);
  await page.getByText(msg(locale, "Account.open")).click();
}

test("the owner deletes a receipt two ways: bill back to unpaid, and bill gone with it", async ({
  page,
}, info) => {
  const locale = localeOf(info);
  await signInAsOwner(page, locale);

  // 1. Delete the receipt and reopen the bill: the patient owes the money again.
  await walkInAndPay(page, locale);
  const receiptUrl = page.url();
  await deleteFromReceipt(page, locale, "reopen");
  await expect(page.getByText(msg(locale, "Account.paidEmpty"))).toBeVisible();
  await expect(page.getByText(msg(locale, "Account.owingEmpty"))).toBeHidden();
  // The old receipt link shows nothing (the page answers 200 because it streams, but there is no receipt on it).
  await page.goto(receiptUrl);
  await expect(page.getByRole("article")).toBeHidden();
  await expect(page.getByRole("button", { name: msg(locale, "Billing.deleteReceipt.start") })).toBeHidden();

  // 2. Delete another receipt from the patient's account, together with its bill: the patient owes nothing.
  const name = await walkInAndPay(page, locale);
  const sql = postgres((process.env.DATABASE_URL_MIGRATOR ?? process.env.TEST_DATABASE_URL_MIGRATOR)!, {
    max: 1,
  });
  const [{ id }] = await sql`select id from patients where name_ar = ${name}`;
  await sql.end();
  await page.goto(url(locale, `/patients?p=${id}`));
  await page.getByText(msg(locale, "Account.open")).click();
  // Each payment is one line; opening it shows what it was for and the receipt actions.
  await page
    .locator("summary")
    .filter({ has: page.locator("span.num") })
    .last()
    .click();
  await page.getByRole("button", { name: msg(locale, "Billing.deleteReceipt.start") }).click();
  await page.getByRole("radio", { name: msg(locale, "Billing.deleteReceipt.withBill") }).check();
  await page.getByLabel(msg(locale, "Billing.deleteReceipt.reason")).fill("اختبار آلي");
  await page.getByRole("button", { name: msg(locale, "Billing.deleteReceipt.confirm") }).click();
  await expect(page.getByText(msg(locale, "Account.paidEmpty"))).toBeVisible();
  await expect(page.getByText(msg(locale, "Account.owingEmpty"))).toBeVisible();

  // 3. Same owner session: finance charts and mixed plans (see finance-plans.ts).
  await financeChartsAndPlans(page, locale);
});
