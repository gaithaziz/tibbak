import { and, eq } from "drizzle-orm";
import type { Tx } from "@/server/db";
import { members } from "@/server/db/schema";

/**
 * The user's active membership in the clinic set on this transaction (RLS scopes it to that
 * clinic), or null. Invited and disabled members can't sign in.
 */
export async function findActiveMember(tx: Tx, userId: string) {
  const [member] = await tx
    .select()
    .from(members)
    .where(and(eq(members.userId, userId), eq(members.status, "active")))
    .limit(1);
  return member ?? null;
}
