import postgres from "postgres";
import { expect, test } from "@playwright/test";
import { ADMIN_ORIGIN, localeOf, msg, PASSWORD, totp, url } from "./helpers";

test.beforeAll(async () => {
  // The platform owner's two-step login is set up in this test, so start from "not set up yet" on every run.
  const sql = postgres((process.env.DATABASE_URL_MIGRATOR ?? process.env.TEST_DATABASE_URL_MIGRATOR)!, {
    max: 1,
  });
  await sql`delete from two_factors where user_id in (select id from users where email = 'admin@tebbak.test')`;
  await sql`update users set two_factor_enabled = false where email = 'admin@tebbak.test'`;
  await sql`delete from sessions where user_id in (select id from users where email = 'admin@tebbak.test')`;
  await sql.end();
});

test("the platform owner signs in with two-step login and changes a clinic's status with a reason", async ({
  page,
}, info) => {
  const locale = localeOf(info);
  test.skip(
    locale !== "ar",
    "The console is Arabic-first; one pass is enough (English shares the same code paths).",
  );
  await page.goto(`${ADMIN_ORIGIN}${url(locale, "/login")}`);
  await page.getByLabel(msg(locale, "Login.email")).fill("admin@tebbak.test");
  await page.getByLabel(msg(locale, "Login.password")).fill(PASSWORD);
  await page.getByRole("button", { name: msg(locale, "Login.submit") }).click();

  // First sign-in forces two-step setup: confirm the password, read the secret, enter its code, accept the backup codes.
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

  // The clinics list, then the demo clinic.
  await expect(page.getByRole("heading", { name: msg(locale, "Admin.clinics") })).toBeVisible();
  await page
    .getByRole("link", { name: /عيادة سمايل/ })
    .first()
    .click();
  await page.getByRole("button", { name: msg(locale, "Admin.status.change") }).click();
  const dialog = page.locator("form").filter({ has: page.getByLabel(msg(locale, "Admin.reason")) });
  await dialog.getByRole("combobox").selectOption("read_only");
  await dialog.getByLabel(msg(locale, "Admin.reason")).fill("اختبار آلي");
  await dialog.getByRole("button", { name: msg(locale, "Admin.status.confirm") }).click();
  await expect(page.getByText(msg(locale, "Admin.status.read_only")).first()).toBeVisible();

  // Put it back so the other flows keep working.
  await page.getByRole("button", { name: msg(locale, "Admin.status.change") }).click();
  const back = page.locator("form").filter({ has: page.getByLabel(msg(locale, "Admin.reason")) });
  await back.getByRole("combobox").selectOption("active");
  await back.getByLabel(msg(locale, "Admin.reason")).fill("إعادة بعد الاختبار");
  await back.getByRole("button", { name: msg(locale, "Admin.status.confirm") }).click();
  await expect(page.getByText(msg(locale, "Admin.status.active")).first()).toBeVisible();
});
