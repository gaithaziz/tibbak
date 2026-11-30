import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { UnknownClinic } from "@/features/auth/unknown-clinic";
import { AccessMessage, StaffShell } from "@/features/staff/staff-shell";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import type { NavKey } from "@/server/permissions/can";
import { getStaffContext, type StaffContext } from "@/server/session";
import { getHostTarget } from "@/server/tenant";

export type StaffOk = Extract<StaffContext, { kind: "ok" }>;

/**
 * The common start of every staff page: host → session → membership → permission, then the shell.
 * Runtime APIs inside, so render it within <Suspense>. `allowed` is the server-side permission check;
 * when it fails the user sees an access message, never the page.
 */
export async function StaffGate({
  active,
  allowed,
  children,
}: {
  active: NavKey;
  allowed: (ctx: StaffOk) => boolean;
  children: (ctx: StaffOk, locale: Locale) => Promise<ReactNode> | ReactNode;
}) {
  const locale = (await getLocale()) as Locale;
  const target = await getHostTarget();
  if (target.kind !== "clinic") notFound();

  const ctx = await getStaffContext();
  switch (ctx.kind) {
    case "no_clinic":
      return (
        <main>
          <UnknownClinic />
        </main>
      );
    case "signed_out":
      return redirect({ href: "/login", locale });
    case "must_change_password":
      return redirect({ href: "/account/password", locale });
    case "needs_two_factor":
      return redirect({ href: "/account/security", locale });
    case "not_member":
    case "clinic_closed":
      return <AccessMessage reason={ctx.kind} />;
  }

  if (!allowed(ctx)) {
    const t = await getTranslations("Access");
    return (
      <StaffShell ctx={ctx} locale={locale} active={active}>
        <main className="mx-auto w-full max-w-3xl px-4 sm:px-8 py-16 text-center">
          <h1 className="text-[20px] font-semibold">{t("noPermission.title")}</h1>
          <p className="mt-1 text-muted">{t("noPermission.body")}</p>
        </main>
      </StaffShell>
    );
  }
  return (
    <StaffShell ctx={ctx} locale={locale} active={active}>
      {await children(ctx, locale)}
    </StaffShell>
  );
}
