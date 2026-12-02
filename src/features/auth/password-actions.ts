"use server";

import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { z } from "zod";
import { allow, hits, rateKey } from "@/features/booking/rate-limit";
import { getAuth } from "@/server/auth";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";

const input = z.object({
  current: z.string().min(1).max(200),
  next: z.string().min(10).max(200),
});

/**
 * Replaces a one-time password with the person's own. Verifies the current password through Better Auth (limited to 10 wrong guesses per 15 minutes), signs every OTHER session out (this one stays),
 * then clears the "must change" flag. The new password can't be the one-time one.
 */
export async function changeOneTimePasswordAction(raw: unknown) {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false as const, error: "weak" as const };
  if (parsed.data.current === parsed.data.next) return { ok: false as const, error: "same" as const };
  const h = await headers();
  const session = await getAuth().api.getSession({ headers: h });
  if (!session) return { ok: false as const, error: "signed_out" as const };
  // This calls the library directly, which skips its HTTP rate limiter: guess-limit the current password here.
  const key = rateKey("auth:pwchange", session.user.id);
  if ((await hits(db(), key, 900)) >= 10) return { ok: false as const, error: "wrong" as const };
  try {
    await getAuth().api.changePassword({
      headers: h,
      body: {
        currentPassword: parsed.data.current,
        newPassword: parsed.data.next,
        // Not `revokeOtherSessions: true`: that also replaces this session, and the new cookie did not reach the browser,
        // which signed the person out right after changing their password. Sign the other devices out in a second step.
        revokeOtherSessions: false,
      },
    });
  } catch {
    await allow(db(), key, 10, 900);
    return { ok: false as const, error: "wrong" as const };
  }
  await getAuth().api.revokeOtherSessions({ headers: h });
  await db().update(users).set({ mustChangePassword: false }).where(eq(users.id, session.user.id));
  return { ok: true as const };
}
