import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { redirect } from "@/i18n/navigation";
import { getAdminContext, type AdminContext } from "@/server/admin-session";
import { AdminMessage, AdminShell } from "./admin-shell";

export type AdminOk = Extract<AdminContext, { kind: "ok" }>;

/** The common start of every super-admin page: admin host → session → platform admin → two-step login → shell. */
export async function AdminGate({
  children,
  active = "clinics",
}: {
  children: (ctx: AdminOk) => Promise<ReactNode> | ReactNode;
  active?: "clinics" | "reports" | "settings";
}) {
  const locale = await getLocale();
  const ctx = await getAdminContext();
  switch (ctx.kind) {
    case "not_admin_host":
      notFound();
    case "signed_out":
      return redirect({ href: "/login", locale });
    case "needs_two_factor":
      return redirect({ href: "/account/security", locale });
    case "not_admin":
    case "unavailable":
      return <AdminMessage reason={ctx.kind} />;
  }
  return (
    <AdminShell ctx={ctx} active={active}>
      {await children(ctx)}
    </AdminShell>
  );
}
