import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  workers: 1,
  retries: 0,
  timeout: 90000,
  expect: { timeout: 20000 },
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:18080",
    browserName: "chromium",
    screenshot: "only-on-failure",
    actionTimeout: 25000,
  },
});
