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

  // Settings: the owner changes their own password (and back, so the demo login keeps working).
  const NEW_PASSWORD = "A-new-demo-pass-1";
  await page
    .getByRole("link", { name: msg(locale, "Admin.settings") })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: msg(locale, "AccountSettings.title"), level: 1 }),
  ).toBeVisible();
  const pw = (key: string) => msg(locale, `AccountSettings.password.${key}`);
  async function changePassword(from: string, to: string) {
    await page.getByLabel(pw("current"), { exact: true }).fill(from);
    await page.getByLabel(pw("next"), { exact: true }).fill(to);
    await page.getByLabel(pw("confirm"), { exact: true }).fill(to);
    await page.getByRole("button", { name: pw("submit") }).click();
    await expect(page.getByText(pw("saved"))).toBeVisible();
  }
  // A wrong current password is refused.
  await page.getByLabel(pw("current"), { exact: true }).fill("not-the-password-1");
  await page.getByLabel(pw("next"), { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel(pw("confirm"), { exact: true }).fill(NEW_PASSWORD);
  await page.getByRole("button", { name: pw("submit") }).click();
  await expect(page.getByText(pw("errors.wrong"))).toBeVisible();
  await changePassword(PASSWORD, NEW_PASSWORD);
  await changePassword(NEW_PASSWORD, PASSWORD);
});
