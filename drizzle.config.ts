import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

// Migrations run as the table-owner role, never as app_user.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/db/schema/index.ts",
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_URL_MIGRATOR ?? "" },
  entities: { roles: true },
  strict: true,
  verbose: true,
});
