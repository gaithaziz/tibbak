import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // DB tests share one Postgres; run files one at a time.
    fileParallelism: false,
  },
});
