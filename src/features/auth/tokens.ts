import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, inArray, isNull } from "drizzle-orm";
import type { Db, Tx } from "@/server/db";
import { authTokens } from "@/server/db/schema";

export type TokenKind = "invite" | "reset" | "support";

/**
 * How long a link works: an invitation is meant to be opened within days, a reset within the hour, and a support
 * entry ticket (super-admin → clinic, opened by the browser straight away) within a minute.
 */
export const TOKEN_TTL_MS: Record<TokenKind, number> = {
  invite: 72 * 3_600_000,
  reset: 3_600_000,
  support: 60_000,
};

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

/** The kinds a password link may be: a support ticket must never set a password. */
export const PASSWORD_KINDS = ["invite", "reset"] as const satisfies readonly TokenKind[];

/**
 * What a link is for, without using it up (to show the right page). Null when unknown, used, expired or not one of
 * `kinds`.
 */
export async function peekToken<K extends TokenKind>(
  database: Writer,
  raw: string,
  kinds: readonly K[],
  now = new Date(),
) {
  if (raw.length < 20 || raw.length > 100) return null;
  const [row] = await database
    .select({ kind: authTokens.kind, userId: authTokens.userId, clinicId: authTokens.issuedClinicId })
    .from(authTokens)
    .where(
      and(
        eq(authTokens.tokenHash, hash(raw)),
        inArray(authTokens.kind, [...kinds]),
        isNull(authTokens.usedAt),
        gt(authTokens.expiresAt, now),
      ),
    );
  return row ? { ...row, kind: row.kind as K } : null;
}

/** Uses a link of one of `kinds` up, atomically: of two simultaneous attempts only one gets the row. */
export async function consumeToken<K extends TokenKind>(
  database: Writer,
  raw: string,
  kinds: readonly K[],
  now = new Date(),
) {
  if (raw.length < 20 || raw.length > 100) return null;
  const [row] = await database
    .update(authTokens)
    .set({ usedAt: now })
    .where(
      and(
        eq(authTokens.tokenHash, hash(raw)),
        inArray(authTokens.kind, [...kinds]),
        isNull(authTokens.usedAt),
        gt(authTokens.expiresAt, now),
      ),
    )
    .returning({ kind: authTokens.kind, userId: authTokens.userId, clinicId: authTokens.issuedClinicId });
  return row ? { ...row, kind: row.kind as K } : null;
}
