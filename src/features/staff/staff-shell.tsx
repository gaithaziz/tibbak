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
      <header className="border-b border-line">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 text-[16px] font-semibold sm:flex-none">
            <span className="inline-flex size-[30px] shrink-0 items-center justify-center rounded-control bg-brand text-white">
              {initial}
            </span>
            <span className="truncate">{clinicName}</span>
          </div>
          {/* Phones: the nav becomes its own scrolling row under the clinic name. */}
          <nav
            aria-label={t("navLabel")}
            className="order-1 -mx-1 flex w-full gap-1 overflow-x-auto sm:order-none sm:mx-0 sm:w-auto sm:overflow-visible"
          >
            {nav.map((key) => (
              <Link
                key={key}
                href={NAV_HREF[key]}
                aria-current={key === active ? "page" : undefined}
                className={`shrink-0 whitespace-nowrap px-3 py-1.5 ${
                  key === active
                    ? "rounded-control bg-surface-2 font-medium text-ink"
                    : "text-muted hover:text-ink"
                }`}
              >
                {tNav(key)}
              </Link>
            ))}
          </nav>
          <div className="hidden flex-1 sm:block" />
          {can(ctx.member, "appointments.view_book", { mode: "write", ownedByMember: true }) && (
            <NewAppointment className="whitespace-nowrap rounded-button bg-brand px-4 py-2 font-medium text-white hover:bg-brand-hover" />
          )}
          {/* The signed-in person and their role are always visible (docs/DESIGN.md principle 6). */}
          <div className="order-2 flex w-full items-center gap-2 sm:order-none sm:w-auto">
            <span className="hidden size-[30px] items-center justify-center rounded-full bg-surface-2 text-[14px] font-semibold sm:inline-flex">
              {ctx.user.name.replace(/^د\.\s*/, "").charAt(0)}
            </span>
            <div className="flex flex-1 items-baseline gap-2 leading-tight sm:flex-none sm:flex-col sm:gap-0">
              <div className="text-[14px] font-medium">{ctx.user.name}</div>
              <div className="text-[13px] text-muted">{tRoles(ctx.member.role)}</div>
            </div>
            <Link
              href="/account/security"
              className="ms-2 rounded-control px-2.5 py-1.5 text-[14px] text-muted hover:bg-surface-2 hover:text-ink"
            >
              {t("security")}
            </Link>
            <SignOutButton
              label={t("signOut")}
              className="rounded-control px-2.5 py-1.5 text-[14px] text-muted hover:bg-surface-2 hover:text-ink"
            />
          </div>
        </div>
      </header>
      {ctx.clinic.status === "read_only" && (
        <p
          role="status"
          className="border-b border-red-fill bg-red-bg px-4 sm:px-8 py-2 text-[14px] text-red-text"
        >
          {t("readOnly")}
        </p>
      )}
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
        <h1 className="text-[18px] font-semibold">{t(`${reason}.title`)}</h1>
        <p className="mt-1 text-muted">{t(`${reason}.body`)}</p>
        <SignOutButton
          label={t("signOut")}
          className="mt-5 rounded-button border border-line-strong px-4 py-2 font-medium hover:bg-surface-2"
        />
      </div>
    </main>
  );
}
