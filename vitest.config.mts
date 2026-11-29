import { config } from "dotenv";
import { defineConfig } from "vitest/config";

// Load .env.local (then .env) so the RLS tests find the test database. CI sets the variables itself.
config({ path: ".env.local", quiet: true });
config({ quiet: true });

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // DB tests share one Postgres; run files one at a time.
    fileParallelism: false,
  },
});
