"use client";

import { useLocale } from "next-intl";
import { Suspense, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Link, usePathname } from "@/i18n/navigation";
import { saveLocaleAction } from "@/features/auth/locale-actions";
import { routing, type Locale } from "@/i18n/routing";

// Each language is named in itself, so someone who can't read the current one still finds it.
const NAME: Record<Locale, string> = { ar: "العربية", en: "English" };

function Switch({ className, icon }: { className?: string; icon?: ReactNode }) {
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const other = routing.locales.find((l) => l !== locale) ?? locale;
  return (
    <Link
      href={search ? `${pathname}?${search}` : pathname}
      locale={other}
      lang={other}
      hrefLang={other}
      onClick={() => void saveLocaleAction(other).catch(() => {})}
      className={className}
    >
      {icon}
      {NAME[other]}
    </Link>
  );
}

/** Switches to the other language on the same page (query kept). Signed-in people also get the choice saved on their account. */
export function LanguageSwitch({ className, icon }: { className?: string; icon?: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <Switch className={className} icon={icon} />
    </Suspense>
  );
}
