/**
 * Applies the SQL migrations in ./drizzle as the table-owner role (DATABASE_URL_MIGRATOR). Bundled into the production
 * image (see Dockerfile) so Render can run it as a pre-deploy step before the new version starts. Prints no data.
 */
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

async function main() {
  const url = process.env.DATABASE_URL_MIGRATOR;
  if (!url) throw new Error("DATABASE_URL_MIGRATOR is not set");
  const client = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await migrate(drizzle(client), { migrationsFolder: process.env.MIGRATIONS_DIR ?? "./drizzle" });
    console.log("migrations applied");
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("migration failed:", error instanceof Error ? error.message : "unknown error");
  process.exit(1);
});
