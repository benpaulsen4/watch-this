import path from "path";
import { defineConfig } from "vitest/config";

// Tests that need a real Postgres: `pnpm test:db`. Kept out of `pnpm test`,
// which runs with no database.
export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    mockReset: true,
    include: ["src/**/*.dbtest.ts"],
    globalSetup: ["./src/test/db/global-setup.ts"],
    env: { DATABASE_URL: process.env.TEST_DATABASE_URL },
    // They share one database, and each test empties it.
    fileParallelism: false,
  },
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
});
