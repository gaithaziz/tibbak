import { LanguageSwitch } from "@/components/language-switch";
import { getTranslations } from "next-intl/server";
import type { CSSProperties, ReactNode } from "react";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { Icon } from "@/components/ui/icons";
import { Link } from "@/i18n/navigation";
import type { AdminContext } from "@/server/admin-session";

type Ok = Extract<AdminContext, { kind: "ok" }>;

/**
 * The super-admin console's shell: TebbDesk's own identity in ink, no clinic colour (DESIGN › Screen index,
 * super-admin). Same structure as the staff shell so the product feels like one thing.
 */
export async function AdminShell({ ctx, children }: { ctx: Ok; children: ReactNode }) {
  const t = await getTranslations("Admin");
  const tShell = await getTranslations("Shell");
  return (
    <div
      className="min-h-screen bg-surface-3 md:flex"
      style={{ "--brand": "var(--ink)", "--brand-hover": "var(--ink-2)" } as CSSProperties}
    >
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-e border-line bg-surface md:flex">
        <div className="flex items-center gap-3 px-5 py-5">
          <span className="inline-flex size-9 items-center justify-center rounded-control bg-ink text-[17px] font-semibold text-white">
            ط
          </span>
          <span className="leading-tight">
            <span className="block text-[16px] font-semibold">{t("brand")}</span>
            <span className="block text-[13px] text-muted">{t("title")}</span>
          </span>
        </div>
        <nav aria-label={tShell("navLabel")} className="flex flex-1 flex-col gap-0.5 px-3">
          <Link
            href="/"
            aria-current="page"
            className="flex h-10 items-center gap-3 rounded-control bg-surface-2 px-3 text-[15px] font-medium shadow-[inset_0_0_0_1px_var(--line)]"
          >
            <Icon name="today" className="text-ink" />
            {t("clinics")}
          </Link>
        </nav>
        <div className="border-t border-line-soft p-4">
          <p className="truncate text-[14px] font-medium">{ctx.user.name}</p>
          <p className="truncate text-[13px] text-muted">{t("role")}</p>
          <LanguageSwitch className="mt-3 flex h-9 items-center rounded-control pe-3 ps-10 text-[14px] text-muted hover:bg-surface-3 hover:text-ink" />
          <SignOutButton
            label={tShell("signOut")}
            icon={<Icon name="logout" size={16} />}
            className="flex h-9 w-full items-center gap-3 rounded-control px-3 text-[14px] text-muted hover:bg-surface-3 hover:text-ink"
          />
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-line bg-surface px-4 py-3 md:hidden">
          <span className="inline-flex size-9 items-center justify-center rounded-control bg-ink text-white">
            ط
          </span>
          <span className="flex-1 text-[16px] font-semibold">{t("title")}</span>
          <LanguageSwitch className="inline-flex h-10 items-center px-2 text-[14px] text-ink-2 hover:text-ink" />
          <SignOutButton
            label=""
            icon={<Icon name="logout" size={18} />}
            className="inline-flex size-10 items-center justify-center"
          />
        </header>
        {children}
      </div>
    </div>
  );
}

/** Shown on admin.<domain> to a signed-in account that isn't a platform admin, or when the platform DB isn't configured. */
export async function AdminMessage({ reason }: { reason: "not_admin" | "unavailable" }) {
  const t = await getTranslations("Admin");
  const tShell = await getTranslations("Shell");
  return (
    <main className="flex min-h-screen items-center justify-center bg-surface-3 px-4">
      <div className="w-full max-w-sm rounded-dialog border border-line bg-surface p-7">
        <h1 className="text-[18px] font-semibold">{t(`${reason}.title`)}</h1>
        <p className="mt-1 text-muted">{t(`${reason}.body`)}</p>
        <SignOutButton
          label={tShell("signOut")}
          className="mt-5 rounded-button border border-line-strong px-4 py-2 font-medium hover:bg-surface-2"
        />
      </div>
    </main>
  );
}
