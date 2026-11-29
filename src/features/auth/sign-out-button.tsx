"use client";

import { useLocale } from "next-intl";
import { useState, type ReactNode } from "react";
import { getPathname } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";

/**
 * Signs out through /api/auth from the browser, then fully reloads the login page.
 * - Not a server action: a redirect rendered inside an action can't read the locale from
 *   next/root-params, which turned the login page into a 404.
 * - A full load, not router.replace: Next keeps visited pages alive in the background, and on a
 *   shared reception computer nothing the previous person typed may survive sign-out.
 */
export function SignOutButton({
  label,
  className,
  icon,
}: {
  label: string;
  className: string;
  icon?: ReactNode;
}) {
  const locale = useLocale();
  const [pending, setPending] = useState(false);
  return (
    <button
      type="button"
      disabled={pending}
      className={className}
      onClick={async () => {
        setPending(true);
        await authClient.signOut();
        window.location.replace(getPathname({ href: "/login", locale }));
      }}
    >
      {icon}
      {label}
    </button>
  );
}
