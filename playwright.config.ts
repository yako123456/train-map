import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;

// 画面の E2E テスト（e2e/*.spec.ts）。本番と同じ動きを確かめるため、ビルドしてから起動する
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "off",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run build && npm run start -- --port ${PORT}`,
    // CI の configure-pages は GITHUB_PAGES=true を設定する。静的書き出しだと next start が使えないので、
    // E2E 用のビルドでは通常モードにする（GitHub Pages 用のビルドは CI の別のステップで行う）
    env: { GITHUB_PAGES: "false" },
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});
