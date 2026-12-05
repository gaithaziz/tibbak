import type { Metadata, Viewport } from "next";
import { Alexandria, IBM_Plex_Sans, IBM_Plex_Sans_Arabic } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import { THEME_SCRIPT } from "@/lib/theme";
import { dirOf, routing, type Locale } from "@/i18n/routing";
import "../globals.css";

const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-arabic",
  display: "swap",
});

const plex = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex",
  display: "swap",
});

const alexandria = Alexandria({
  subsets: ["arabic", "latin"],
  variable: "--font-alexandria",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "طبّ ديسك · TebbDesk", template: "%s · طبّ ديسك" },
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "طبّ ديسك", statusBarStyle: "default" },
};

// viewport-fit=cover: phones report the home-swipe area (env(safe-area-inset-*)), so bars can stay clear of it.
export const viewport: Viewport = { themeColor: "#10303f", viewportFit: "cover" };

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({ children }: LayoutProps<"/[locale]">) {
  const locale = (await getLocale()) as Locale;

  return (
    <html
      lang={locale}
      dir={dirOf(locale)}
      className={`${plexArabic.variable} ${plex.variable} ${alexandria.variable} h-full antialiased`}
      // The theme script sets data-theme before React hydrates.
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full bg-surface text-ink">
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
