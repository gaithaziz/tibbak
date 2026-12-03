import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { Page, PageHeader, PageSkeleton } from "@/components/ui/page";
import { NewRoleForm, RoleCard } from "@/features/roles/roles-editor";
import { listRoles } from "@/features/roles/service";
import { StaffGate } from "@/features/staff/staff-gate";
import { withTenant } from "@/server/db";
import { can } from "@/server/permissions/can";

export async function generateMetadata() {
  const t = await getTranslations("RoleEditor");
  return { title: t("title") };
}

/** Settings › Roles: the clinic's own roles, each built from a default role (every plan, phase 5). */
export default function RolesPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StaffGate active="settings" allowed={(ctx) => can(ctx.member, "settings.manage")}>
        {async (ctx) => {
          const t = await getTranslations("RoleEditor");
          const ts = await getTranslations("Settings");
          const actor = {
            clinicId: ctx.clinic.id,
            userId: ctx.user.id,
            memberId: ctx.member.id,
            role: ctx.member.role,
            discountLimitPct: ctx.member.discountLimitPct,
          };
          const roles = await withTenant(ctx.clinic.id, (tx) => listRoles(tx, actor));
          return (
            <Page narrow="lg">
              <PageHeader back={{ href: "/settings", label: ts("title") }} title={t("title")} />
              <p className="mb-6 max-w-2xl text-[15px] text-muted">{t("body")}</p>
              <Card title={t("new")} bodyClassName="p-5">
                <NewRoleForm />
              </Card>
              <div className="mt-6 flex flex-col gap-4">
                {roles.length === 0 ? (
                  <p className="text-[15px] text-muted">{t("empty")}</p>
                ) : (
                  roles.map((r) => <RoleCard key={r.id} role={r} />)
                )}
              </div>
            </Page>
          );
        }}
      </StaffGate>
    </Suspense>
  );
}
