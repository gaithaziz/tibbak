import { test as setup } from "@playwright/test";
import { login } from "./helpers";

/** Signs reception in once and keeps the session, so the flows don't hit the sign-in rate limit (5 a minute per address). */
setup("reception session", async ({ page }) => {
  await login(page, "ar", "rahaf@smile.test");
  await page.context().storageState({ path: "tests/e2e/.auth/reception.json" });
});
