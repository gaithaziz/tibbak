import { headers } from "next/headers";
import { isPlatformAdmin } from "@/features/admin/access";
import { getAuth } from "@/server/auth";
import { isPlatformConfigured, platformDb } from "@/server/db/platform";
import { getHostTarget } from "@/server/tenant";

type AdminData = { user: { id: string; name: string; email: string; twoFactorEnabled: boolean } };

export type AdminContext =
  | ({ kind: "ok" } & AdminData)
  /** A platform admin who hasn't set up two-step login yet: required before anything else. */
  | ({ kind: "needs_two_factor" } & AdminData)
  | { kind: "not_admin_host" }
  | { kind: "unavailable" }
  | { kind: "signed_out" }
  | { kind: "not_admin" };

/**
 * Who is using the super-admin console (admin.<domain>). Runtime API: call it inside <Suspense>.
 * Every admin page and action starts here and continues only on `kind: "ok"`. Two-step login is always
 * required for platform admins (ARCHITECTURE › Auth).
 */
export async function getAdminContext(): Promise<AdminContext> {
  const target = await getHostTarget();
  if (target.kind !== "admin") return { kind: "not_admin_host" };
  if (!isPlatformConfigured()) return { kind: "unavailable" };
  const session = await getAuth().api.getSession({ headers: await headers() });
  if (!session) return { kind: "signed_out" };
  if (!(await isPlatformAdmin(platformDb(), session.user.id))) return { kind: "not_admin" };
  const twoFactorEnabled = session.user.twoFactorEnabled === true;
  const data: AdminData = {
    user: { id: session.user.id, name: session.user.name, email: session.user.email, twoFactorEnabled },
  };
  return twoFactorEnabled ? { kind: "ok", ...data } : { kind: "needs_two_factor", ...data };
}
