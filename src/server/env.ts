import { z } from "zod";

/** Server env, validated once on first use. Add every new variable here (docs/ARCHITECTURE.md › Environments). */
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  /** App connection: the `app_user` role, which is subject to row-level security. */
  DATABASE_URL: z.url(),
  /** Migrations and seeding only: the table-owner role. Never used by the running app. */
  DATABASE_URL_MIGRATOR: z.url().optional(),
  /** Clinics live on <slug>.<APP_BASE_DOMAIN>; super-admin on admin.<APP_BASE_DOMAIN>. */
  APP_BASE_DOMAIN: z.string().min(1).default("localhost:3000"),
  /** Signs session cookies. 32+ random characters; different per environment. */
  BETTER_AUTH_SECRET: z.string().min(32),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

export function getEnv(): Env {
  if (cached) return cached;
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    // Name the broken variables, never print their values.
    const fields = result.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid or missing environment variables: ${fields}`);
  }
  cached = result.data;
  return cached;
}
