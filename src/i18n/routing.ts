import { defineRouting } from "next-intl/routing";

// Arabic is the default and has no URL prefix; English lives under /en.
// No automatic detection: clinics in Jordan get Arabic unless someone chooses English.
export const routing = defineRouting({
  locales: ["ar", "en"],
  defaultLocale: "ar",
  localePrefix: "as-needed",
  localeDetection: false,
});

export type Locale = (typeof routing.locales)[number];

export const rtlLocales: ReadonlySet<Locale> = new Set(["ar"]);

export function dirOf(locale: Locale): "rtl" | "ltr" {
  return rtlLocales.has(locale) ? "rtl" : "ltr";
}
