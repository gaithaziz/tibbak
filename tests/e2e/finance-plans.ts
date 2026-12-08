import postgres from "postgres";
import { expect, type Page } from "@playwright/test";
import { msg, url, type Locale } from "./helpers";

/**
 * Finance overview charts read out on hover and with the arrow keys, and a mixed per-visit plan is sold from a
 * patient's panel. Runs inside the owner's session of delete-receipt.spec.ts: a second owner sign-in would trip the
 * login rate limit (several attempts a minute) for the tests after it.
 */
export async function financeChartsAndPlans(page: Page, locale: Locale) {
  // Finance overview: hover the daily chart and read the tooltip.
  await page.goto(url(locale, "/finance"));
  const chart = page.getByRole("group", { name: msg(locale, "Finance.daily") });
  await expect(chart).toBeVisible();
  const box = (await chart.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await expect(chart.getByRole("status")).toBeVisible();
  // keyboard works too
  await chart.focus();
  await page.keyboard.press("ArrowRight");
  await expect(chart.getByRole("status")).toBeVisible();
  await expect(page.getByRole("group", { name: msg(locale, "Finance.yearTitle") })).toBeVisible();

  // Sell a two-line plan, billed per visit, from a patient's panel.
  const sql = postgres((process.env.DATABASE_URL_MIGRATOR ?? process.env.TEST_DATABASE_URL_MIGRATOR)!, {
    max: 1,
  });
  const [p] =
    await sql`select id from patients where clinic_id = (select id from clinics where slug = 'smile')
      and deleted_at is null order by created_at limit 1`;
  // The seeded clinic is dental (its panel shows the tooth summary); packages show for a physio clinic. The suite runs
  // on one worker, so flip it for this test and put it back in `finally`.
  const [clinic] = await sql`select specialty_pack as pack from clinics where slug = 'smile'`;
  await sql`update clinics set specialty_pack = 'physio' where slug = 'smile'`;
  try {
    await page.goto(url(locale, `/patients?p=${p.id}`));
    await page.getByRole("button", { name: msg(locale, "Packages.sell") }).click();
    await page.getByRole("button", { name: msg(locale, "Packages.addLine").replace("+ ", "") }).click();
    await page.getByLabel(msg(locale, "Packages.planTitle")).fill("خطة اختبار");
    await page.getByLabel(msg(locale, "Packages.billPerVisit")).check();
    await page.getByRole("button", { name: msg(locale, "Packages.confirmPerVisit") }).click();
    await expect(page.getByText("خطة اختبار")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(msg(locale, "Packages.perVisitBadge")).first()).toBeVisible();
    const rows =
      await sql`select count(*)::int as n from packages where plan_title = 'خطة اختبار' and bill_mode = 'per_visit'`;
    expect(rows[0].n).toBeGreaterThanOrEqual(2);
  } finally {
    await sql`update clinics set specialty_pack = ${clinic.pack} where slug = 'smile'`;
    await sql.end();
  }
}
