import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb, type Db } from "@/server/db";
import { users } from "@/server/db/schema";
import { uuidv7 } from "@/server/db/uuid";

const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DATABASE_URL_MIGRATOR;

const state = vi.hoisted(() => ({ userId: null as string | null, db: undefined as unknown }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/server/auth", () => ({
  getAuth: () => ({
    api: { getSession: async () => (state.userId ? { user: { id: state.userId } } : null) },
  }),
}));
vi.mock("@/server/db", async (orig) => ({
  ...(await orig<typeof import("@/server/db")>()),
  db: () => state.db,
}));

import { savedLocaleAction, saveLocaleAction } from "./locale-actions";

describe.skipIf(!appUrl || !ownerUrl)("saved language", () => {
  let owner: Db;
  const id = uuidv7();

  beforeAll(async () => {
    owner = createDb(ownerUrl!, { max: 1 });
    state.db = owner;
    await owner.insert(users).values({ id, name: "مستخدم لغة", email: `${id}@test.test` });
  });

  afterAll(async () => {
    if (!owner) return;
    await owner.delete(users).where(eq(users.id, id));
  });

  it("is null until a language is saved, then returns it", async () => {
    state.userId = id;
    expect(await savedLocaleAction()).toBeNull();
    await saveLocaleAction("en");
    expect(await savedLocaleAction()).toBe("en");
    await saveLocaleAction("ar");
    expect(await savedLocaleAction()).toBe("ar");
  });

  it("ignores unknown languages and signed-out callers", async () => {
    state.userId = id;
    await saveLocaleAction("fr");
    expect(await savedLocaleAction()).toBe("ar");
    state.userId = null;
    await saveLocaleAction("en");
    expect(await savedLocaleAction()).toBeNull();
    state.userId = id;
    expect(await savedLocaleAction()).toBe("ar");
  });
});
