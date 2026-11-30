import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, type TestInfo } from "@playwright/test";

export const PASSWORD = "smile-demo-2026";
export const PORT = 3100;
export const ADMIN_ORIGIN = `http://admin.localhost:${PORT}`;

export type Locale = "ar" | "en";
export const localeOf = (info: TestInfo): Locale => info.project.metadata.locale as Locale;

/** A path in the right language: Arabic is the default and has no prefix, English lives under /en. */
export const url = (locale: Locale, path: string) =>
  locale === "en" ? `/en${path === "/" ? "" : path}` : path;

const messages: Record<Locale, unknown> = {
  ar: JSON.parse(readFileSync(join(process.cwd(), "messages/ar.json"), "utf8")),
  en: JSON.parse(readFileSync(join(process.cwd(), "messages/en.json"), "utf8")),
};

/** A UI string by its message key, so the tests read the same text the screen shows in either language. */
export function msg(locale: Locale, key: string, vars: Record<string, string | number> = {}): string {
  const value = key
    .split(".")
    .reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], messages[locale]);
  if (typeof value !== "string") throw new Error(`missing message ${locale}:${key}`);
  return value.replace(/\{(\w+)\}/g, (_, v) => String(vars[v] ?? `{${v}}`));
}

/** Signs in on the clinic host. Reception and doctor accounts have no two-step login. */
export async function login(page: Page, locale: Locale, email: string) {
  await page.goto(url(locale, "/login"));
  await page.getByLabel(msg(locale, "Login.email")).fill(email);
  await page.getByLabel(msg(locale, "Login.password")).fill(PASSWORD);
  await page.getByRole("button", { name: msg(locale, "Login.submit") }).click();
  await expect(page.getByRole("navigation").first()).toBeVisible();
}

/** The 6-digit code an authenticator app would show (RFC 6238, SHA-1, 30 s) for a base32 secret. */
export function totp(secret: string, at = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = secret
    .replace(/[\s=]/g, "")
    .toUpperCase()
    .split("")
    .map((c) => alphabet.indexOf(c).toString(2).padStart(5, "0"))
    .join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const h = createHmac("sha1", key).update(counter).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
