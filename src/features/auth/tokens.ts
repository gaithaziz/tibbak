import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import type { Db, Tx } from "@/server/db";
import { authTokens } from "@/server/db/schema";

export type TokenKind = "invite" | "reset";

/** How long a link works: an invitation is meant to be opened within days, a reset within the hour. */
export const TOKEN_TTL_MS: Record<TokenKind, number> = { invite: 72 * 3_600_000, reset: 3_600_000 };

type Writer = Pick<Db | Tx, "insert" | "update" | "select">;

const hash = (raw: string) => createHash("sha256").update(raw).digest("hex");

/** A new link secret for a user. Older unused links of the same kind stop working. Returns the raw secret (never stored). */
export async function createToken(
  database: Writer,
  input: { userId: string; kind: TokenKind; clinicId: string },
  now = new Date(),
): Promise<string> {
  await database
    .update(authTokens)
    .set({ usedAt: now })
    .where(
      and(eq(authTokens.userId, input.userId), eq(authTokens.kind, input.kind), isNull(authTokens.usedAt)),
    );
  const raw = randomBytes(32).toString("base64url");
  await database.insert(authTokens).values({
    userId: input.userId,
    kind: input.kind,
    issuedClinicId: input.clinicId,
    tokenHash: hash(raw),
    expiresAt: new Date(now.getTime() + TOKEN_TTL_MS[input.kind]),
  });
  return raw;
}

/** What a link is for, without using it up (to show the right page). Null when unknown, used or expired. */
export async function peekToken(database: Writer, raw: string, now = new Date()) {
  if (raw.length < 20 || raw.length > 100) return null;
  const [row] = await database
    .select({ kind: authTokens.kind, userId: authTokens.userId, clinicId: authTokens.issuedClinicId })
    .from(authTokens)
    .where(
      and(eq(authTokens.tokenHash, hash(raw)), isNull(authTokens.usedAt), gt(authTokens.expiresAt, now)),
    );
  return row ?? null;
}

/** Uses a link up, atomically: of two simultaneous attempts only one gets the row. */
export async function consumeToken(database: Writer, raw: string, now = new Date()) {
  if (raw.length < 20 || raw.length > 100) return null;
  const [row] = await database
    .update(authTokens)
    .set({ usedAt: now })
    .where(and(eq(authTokens.tokenHash, hash(raw)), isNull(authTokens.usedAt), gt(authTokens.expiresAt, now)))
    .returning({ kind: authTokens.kind, userId: authTokens.userId, clinicId: authTokens.issuedClinicId });
  return row ?? null;
}
