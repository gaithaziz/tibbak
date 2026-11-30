"use server";

import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { z } from "zod";
import { routing } from "@/i18n/routing";
import { getAuth } from "@/server/auth";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";

const locale = z.enum(routing.locales);

/** Remembers the language a signed-in person chose, so the next sign-in opens in it. Signed out: nothing to save. */
export async function saveLocaleAction(raw: unknown): Promise<void> {
  const parsed = locale.safeParse(raw);
  if (!parsed.success) return;
  const session = await getAuth().api.getSession({ headers: await headers() });
  if (!session) return;
  await db().update(users).set({ locale: parsed.data }).where(eq(users.id, session.user.id));
}

/** The saved language of whoever just signed in, or null when they never chose one. */
export async function savedLocaleAction(): Promise<z.infer<typeof locale> | null> {
  const session = await getAuth().api.getSession({ headers: await headers() });
  if (!session) return null;
  const [row] = await db().select({ locale: users.locale }).from(users).where(eq(users.id, session.user.id));
  const parsed = locale.safeParse(row?.locale);
  return parsed.success ? parsed.data : null;
}
