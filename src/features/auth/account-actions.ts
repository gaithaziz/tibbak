"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { allow, clientIp, rateKey } from "@/features/booking/rate-limit";
import { routing } from "@/i18n/routing";
import { clinicOrigin } from "@/lib/host";
import { db } from "@/server/db";
import { sendEmail } from "@/server/email";
import { getEnv } from "@/server/env";
import { getCurrentClinic } from "@/server/tenant";
import { prepareReset, setPasswordWithToken } from "./account-service";
import { resetEmail } from "./email-content";

/** "Forgot password": always answers the same way, so nobody can learn which emails have an account here. */
export async function requestResetAction(input: unknown) {
  const parsed = z.object({ email: z.email().max(320), locale: z.enum(routing.locales) }).safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "invalid" as const };
  const clinic = await getCurrentClinic();
  if (clinic) {
    try {
      const ip = clientIp(await headers());
      const { locale } = parsed.data;
      const link = await prepareReset(clinic.id, parsed.data.email, ip);
      if (link) {
        const origin = clinicOrigin(clinic.slug, getEnv().APP_BASE_DOMAIN);
        const url = `${origin}${locale === "en" ? "/en" : ""}/set-password/${link.token}`;
        await sendEmail(
          await resetEmail(locale, {
            to: link.to,
            name: link.name,
            clinicName: locale === "en" && clinic.nameEn ? clinic.nameEn : clinic.nameAr,
            link: url,
          }),
        );
      }
    } catch (error) {
      // Never tell the visitor (that would reveal which emails exist); the type of failure is enough for the log.
      console.error("password reset email failed:", error instanceof Error ? error.name : "unknown");
    }
  }
  return { ok: true as const };
}

/** The page behind an invitation or reset link: the person chooses their own password. */
export async function setPasswordAction(input: unknown) {
  const parsed = z
    .object({ token: z.string().min(20).max(100), password: z.string().min(1).max(200) })
    .safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "weak" as const };
  const ip = clientIp(await headers());
  if (!(await allow(db(), rateKey("auth:setpw:ip", ip), 20, 3600)))
    return { ok: false as const, error: "invalid_token" as const };
  return setPasswordWithToken(parsed.data.token, parsed.data.password);
}
