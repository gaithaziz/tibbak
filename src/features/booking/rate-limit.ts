import { createHmac } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Db } from "@/server/db";
import { getEnv } from "@/server/env";

/** Anything with `execute`, so tests can pass their own connection. */
type Executor = Pick<Db, "execute">;

/** A key that identifies an IP or phone without storing it: an HMAC under the server secret, scoped by purpose. */
export function rateKey(scope: string, value: string, secret = getEnv().BETTER_AUTH_SECRET): string {
  return `${scope}:${createHmac("sha256", secret).update(value).digest("hex").slice(0, 32)}`;
}

/**
 * Counts one hit for `key` in the current window and says whether it is still within `limit`. Uses the same Postgres
 * table as the sign-in limiter (`rate_limits`, no Redis); the window is part of the row key, so every instance agrees.
 * A hit over the limit still counts. Old windows are swept now and then.
 */
export async function allow(
  db: Executor,
  key: string,
  limit: number,
  windowSec: number,
  now = new Date(),
): Promise<boolean> {
  const window = Math.floor(now.getTime() / (windowSec * 1000));
  const rowKey = `${key}:${window}`;
  const rows = (await db.execute(sql`
    insert into rate_limits (id, key, count, last_request) values (${rowKey}, ${rowKey}, 1, ${now.getTime()})
    on conflict (key) do update set count = rate_limits.count + 1, last_request = ${now.getTime()}
    returning count`)) as unknown as { count: number }[];
  if (Math.random() < 0.02)
    await db.execute(
      sql`delete from rate_limits where key like 'book:%' and last_request < ${now.getTime() - 2 * 86_400_000}`,
    );
  return Number(rows[0]?.count ?? 1) <= limit;
}

/** Who is asking, for rate limits: Cloudflare's header first, then the proxy chain's first hop. */
export function clientIp(headers: Headers): string {
  return (
    headers.get("cf-connecting-ip") ??
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    headers.get("x-real-ip") ??
    "unknown"
  );
}
