/**
 * Creates the first (or another) platform super-admin: a login on admin.<domain> that can create clinics and record
 * payments. Run it once per environment, from your own machine, against that environment's database:
 *
 *   ADMIN_EMAIL=you@example.com ADMIN_NAME="Your name" DATABASE_URL_MIGRATOR=<owner url> pnpm db:create-admin
 *
 * The password is typed at a hidden prompt (or read from ADMIN_PASSWORD for automation): it is never stored in the repo
 * or printed. Two-step login is set up at the first sign-in; the console refuses to open without it.
 * It refuses an email that already has a login, so it can never take over an existing account.
 */
import { hashPassword } from "better-auth/crypto";
import { config } from "dotenv";
import { eq } from "drizzle-orm";
import { createInterface } from "node:readline";
import { createDb } from "../src/server/db";
import { accounts, platformAdmins, users } from "../src/server/db/schema";
import { uuidv7 } from "../src/server/db/uuid";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

function askHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    // Suppress the echo of what is typed (only the question itself is written).
    (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s) => {
      if (s.startsWith(question)) process.stdout.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
  });
}

async function main() {
  const url = process.env.DATABASE_URL_MIGRATOR;
  if (!url) throw new Error("DATABASE_URL_MIGRATOR is not set");
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const name = process.env.ADMIN_NAME?.trim();
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
    throw new Error("set ADMIN_EMAIL to a valid email");
  if (!name) throw new Error("set ADMIN_NAME");
  const password = process.env.ADMIN_PASSWORD ?? (await askHidden("Password (12+ characters): "));
  if (password.length < 12) throw new Error("the password must be at least 12 characters");

  const db = createDb(url, { max: 1 });
  try {
    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
    if (existing) throw new Error("that email already has a login; use another email");
    const id = uuidv7();
    await db.insert(users).values({ id, email, name, emailVerified: true });
    await db.insert(accounts).values({
      id: uuidv7(),
      userId: id,
      accountId: id,
      providerId: "credential",
      password: await hashPassword(password),
    });
    await db.insert(platformAdmins).values({ userId: id });
    console.log(
      `platform admin created for ${email}. Sign in at admin.<your domain> and set up two-step login.`,
    );
  } finally {
    await db.$client.end();
  }
}

main().catch((error) => {
  console.error("failed:", error instanceof Error ? error.message : "unknown error");
  process.exit(1);
});
