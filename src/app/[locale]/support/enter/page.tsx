import { getTranslations } from "next-intl/server";
import { AuthLayout } from "@/features/auth/auth-layout";
import { SupportEnter } from "@/features/admin/support-enter";

export async function generateMetadata() {
  const t = await getTranslations("SupportEnter");
  return { title: t("title"), robots: { index: false } };
}

/** Landing page for a super-admin support link (src/features/admin/support-entry.ts). */
export default function SupportEnterPage() {
  return (
    <AuthLayout>
      <SupportEnter />
    </AuthLayout>
  );
}
