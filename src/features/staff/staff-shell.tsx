import { getTranslations } from "next-intl/server";
import type { CSSProperties, ReactNode } from "react";
import { NewAppointment } from "@/features/appointments/new-appointment";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { Link } from "@/i18n/navigation";
import { can, navFor, type NavKey } from "@/server/permissions/can";
import type { StaffContext } from "@/server/session";

type Ok = Extract<StaffContext, { kind: "ok" }>;

const NAV_HREF: Record<NavKey, string> = {
  today: "/",
  calendar: "/calendar",
  patients: "/patients",
  cashbox: "/cashbox",
  finance: "/finance",
  settings: "/settings",
};

/** Top bar for every staff screen (docs/DESIGN.md › Layout): clinic, role-based nav, user chip. */
export async function StaffShell({
  ctx,
  locale,
  active,
  children,
}: {
  ctx: Ok;
  locale: string;
  active?: NavKey;
  children: ReactNode;
}) {
  const t = await getTranslations("Shell");
  const tNav = await getTranslations("Nav");
  const tRoles = await getTranslations("Roles");
  const nav = navFor(ctx.member);
  const clinicName = locale === "en" && ctx.clinic.nameEn ? ctx.clinic.nameEn : ctx.clinic.nameAr;
  const initial = ctx.clinic.nameAr.replace(/^عيادة\s+/, "").charAt(0);

  return (
    <div className="flex min-h-screen flex-col" style={{ "--brand": ctx.clinic.brandColor } as CSSProperties}>
      <header className="flex flex-wrap items-center gap-5 border-b border-line px-8 py-3.5">
        <div className="flex items-center gap-2.5 text-[15px] font-semibold">
          <span className="inline-flex size-[30px] items-center justify-center rounded-control bg-brand text-white">
            {initial}
          </span>
          {clinicName}
        </div>
        <nav aria-label={t("navLabel")} className="flex gap-1">
          {nav.map((key) => (
            <Link
              key={key}
              href={NAV_HREF[key]}
              aria-current={key === active ? "page" : undefined}
              className={
                key === active
                  ? "rounded-control bg-surface-2 px-3 py-1.5 font-medium text-ink"
                  : "px-3 py-1.5 text-muted hover:text-ink"
              }
            >
              {tNav(key)}
            </Link>
          ))}
        </nav>
        <div className="flex-1" />
        {can(ctx.member, "appointments.view_book", { mode: "write", ownedByMember: true }) && (
          <NewAppointment className="rounded-button bg-brand px-4 py-2 font-medium text-white hover:bg-brand-hover" />
        )}
        <div className="flex items-center gap-2">
          <span className="inline-flex size-[30px] items-center justify-center rounded-full bg-surface-2 text-[13px] font-semibold">
            {ctx.user.name.replace(/^د\.\s*/, "").charAt(0)}
          </span>
          <div className="leading-tight">
            <div className="text-[13px] font-medium">{ctx.user.name}</div>
            <div className="text-[12px] text-muted">{tRoles(ctx.member.role)}</div>
          </div>
          <Link
            href="/account/security"
            className="ms-2 rounded-control px-2.5 py-1.5 text-[13px] text-muted hover:bg-surface-2 hover:text-ink"
          >
            {t("security")}
          </Link>
          <SignOutButton
            label={t("signOut")}
            className="rounded-control px-2.5 py-1.5 text-[13px] text-muted hover:bg-surface-2 hover:text-ink"
          />
        </div>
      </header>
      {children}
    </div>
  );
}

/** Shown when someone is signed in but can't use this clinic. */
export async function AccessMessage({ reason }: { reason: "not_member" | "clinic_closed" }) {
  const t = await getTranslations("Access");
  return (
    <main className="flex min-h-screen items-center justify-center bg-surface-3 px-4">
      <div className="w-full max-w-sm rounded-dialog border border-line bg-surface p-7">
        <h1 className="text-[17px] font-semibold">{t(`${reason}.title`)}</h1>
        <p className="mt-1 text-muted">{t(`${reason}.body`)}</p>
        <SignOutButton
          label={t("signOut")}
          className="mt-5 rounded-button border border-line-strong px-4 py-2 font-medium hover:bg-surface-2"
        />
      </div>
    </main>
  );
}
