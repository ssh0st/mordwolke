import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/browser",
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: process.env.WEB_URL ?? "http://127.0.0.1:13000",
    viewport: { width: 1440, height: 1000 },
    locale: "ru-RU",
  },
});
