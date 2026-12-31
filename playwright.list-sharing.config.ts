import { defineConfig, devices } from "@playwright/test";

import { E2E_BASE_URL } from "./e2e/series-finale/env/test-env";

// No webServer: `pnpm e2e:sharing` starts the server, and global-setup.ts
// refuses to run against any other.
export default defineConfig({
  testDir: "./e2e/list-sharing/specs",
  testMatch: /.*\.e2e\.ts$/,
  globalSetup: "./e2e/list-sharing/global-setup.ts",
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  outputDir: "./e2e/list-sharing/artifacts",
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: E2E_BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
});
