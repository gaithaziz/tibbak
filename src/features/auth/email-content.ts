import { getTranslations } from "next-intl/server";
import type { Email } from "@/server/email";

/** The two emails of M1.4. Text only, in the person's language; no patient data, only names and one link. */
export async function inviteEmail(
  locale: string,
  input: { to: string; name: string; clinicName: string; link: string },
): Promise<Email> {
  const t = await getTranslations({ locale, namespace: "Email" });
  return {
    to: input.to,
    subject: t("invite.subject", { clinic: input.clinicName }),
    text: t("invite.body", { name: input.name, clinic: input.clinicName, link: input.link }),
  };
}

export async function resetEmail(
  locale: string,
  input: { to: string; name: string; clinicName: string; link: string },
): Promise<Email> {
  const t = await getTranslations({ locale, namespace: "Email" });
  return {
    to: input.to,
    subject: t("reset.subject", { clinic: input.clinicName }),
    text: t("reset.body", { name: input.name, clinic: input.clinicName, link: input.link }),
  };
}
