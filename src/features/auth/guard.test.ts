import { sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb, type Db } from "@/server/db";

const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DATABASE_URL_MIGRATOR;

const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("@/server/env", () => ({
  getEnv: () => ({ CLIENT_IP_HOPS: 1, BETTER_AUTH_SECRET: "test-secret-that-is-at-least-32-chars-long" }),
}));
vi.mock("@/server/db", async (orig) => ({
  ...(await orig<typeof import("@/server/db")>()),
  db: () => state.db,
}));

import { CLIENT_IP_HEADER } from "@/lib/client-ip";
import { ACCOUNT_FAILURES, guardAuth } from "./guard";

const signIn = (email: string, headers: Record<string, string> = {}) =>
  new Request("http://smile.localhost:3000/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ email, password: "wrong-password-1" }),
  });

describe.skipIf(!appUrl || !ownerUrl)("sign-in guard", () => {
  let owner: Db;
  const run = Date.now().toString(36);

  beforeAll(() => {
    owner = createDb(ownerUrl!, { max: 1 });
    state.db = owner;
  });
  afterAll(async () => {
    if (owner) await owner.execute(sql`delete from rate_limits where key like 'auth:acct:%'`);
  });

  it("hands the library only the address our own rule picks, never the client's copy", async () => {
    let seen: Headers | undefined;
    await guardAuth(
      signIn(`a-${run}@test.test`, {
        "x-forwarded-for": "203.0.113.50, 198.51.100.7",
        [CLIENT_IP_HEADER]: "6.6.6.6",
        "cf-connecting-ip": "7.7.7.7",
      }),
      async (req) => {
        seen = req.headers;
        return new Response(null, { status: 200 });
      },
    );
    expect(seen?.get(CLIENT_IP_HEADER)).toBe("198.51.100.7");
  });

  it("sets no address header when none can be trusted, and drops a forged one", async () => {
    let seen: Headers | undefined;
    await guardAuth(signIn(`b-${run}@test.test`, { [CLIENT_IP_HEADER]: "6.6.6.6" }), async (req) => {
      seen = req.headers;
      return new Response(null, { status: 200 });
    });
    expect(seen?.has(CLIENT_IP_HEADER)).toBe(false);
  });

  it("refuses an account after too many wrong passwords, from any address", async () => {
    const email = `c-${run}@test.test`;
    const fail = async () => new Response(null, { status: 401 });
    for (let i = 0; i < ACCOUNT_FAILURES; i++) {
      const res = await guardAuth(signIn(email, { "x-forwarded-for": `198.51.100.${i + 1}` }), fail);
      expect(res.status).toBe(401);
    }
    let reached = false;
    const res = await guardAuth(signIn(email, { "x-forwarded-for": "198.51.100.200" }), async () => {
      reached = true;
      return new Response(null, { status: 200 });
    });
    expect(res.status).toBe(429);
    expect(reached).toBe(false);
    // Another account is untouched, and the email's case and spaces don't matter.
    expect((await guardAuth(signIn(`d-${run}@test.test`), fail)).status).toBe(401);
    expect((await guardAuth(signIn(` ${email.toUpperCase()} `), fail)).status).toBe(429);
  });

  it("counts only failures, so many good sign-ins are never locked out", async () => {
    const email = `e-${run}@test.test`;
    const ok = async () => new Response(null, { status: 200 });
    for (let i = 0; i < ACCOUNT_FAILURES + 5; i++) {
      expect((await guardAuth(signIn(email), ok)).status).toBe(200);
    }
  });

  it("works on the request class Next.js passes to route handlers, and forwards the body", async () => {
    const email = `f-${run}@test.test`;
    let seenBody = "";
    const res = await guardAuth(
      new NextRequest("http://smile.localhost:3000/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password: "wrong-password-1" }),
      }),
      async (req) => {
        seenBody = await req.text();
        return new Response(null, { status: 200 });
      },
    );
    expect(res.status).toBe(200);
    expect(JSON.parse(seenBody).email).toBe(email);
  });
});
