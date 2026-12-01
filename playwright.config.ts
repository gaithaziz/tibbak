import { config } from "dotenv";
import { defineConfig, devices } from "@playwright/test";

config({ path: ".env.local", quiet: true });

/**
 * End-to-end flows (CLAUDE.md › Testing), headless Chromium, in Arabic (RTL) and English.
 * They run against a production build on port 3100 and a database seeded with fake data (scripts/e2e.sh prepares both;
 * CI does the same). `*.localhost` resolves to this machine in Chromium, so no hosts-file edits are needed.
 */
const PORT = 3100;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false, // the flows share one seeded clinic
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["github"], ["list"]] : [["list"]],
  use: {
    baseURL: `http://smile.localhost:${PORT}`,
    trace: "retain-on-failure",
    headless: true,
    // Local escape hatch when the matching browser build isn't downloaded: PW_CHROMIUM_PATH=/path/to/chrome-headless-shell.
    launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined },
    ...devices["Desktop Chrome"],
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "ar",
      dependencies: ["setup"],
      testIgnore: /auth\.setup\.ts/,
      use: { locale: "ar-JO", storageState: "tests/e2e/.auth/reception.json" },
      metadata: { locale: "ar" },
    },
    {
      name: "en",
      dependencies: ["setup"],
      testIgnore: /auth\.setup\.ts/,
      use: { locale: "en-US", storageState: "tests/e2e/.auth/reception.json" },
      metadata: { locale: "en" },
    },
  ],
  webServer: {
    command: `pnpm start -p ${PORT}`,
    url: `http://smile.localhost:${PORT}/login`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      APP_BASE_DOMAIN: `localhost:${PORT}`,
      // Cloudflare's published always-pass keys, so the public booking page can be driven end to end.
      // Makes the password-reset pages available; the suite never asks for a real email to be sent.
      RESEND_API_KEY: "e2e-never-used",
      TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
      TURNSTILE_SECRET: "1x0000000000000000000000000000000AA",
    },
  },
});
