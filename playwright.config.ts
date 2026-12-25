import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const BASE_PATH = "/train-map"; // next.config.ts の basePath と同じ
const url = `http://localhost:${PORT}${BASE_PATH}/`;
const serve = `node e2e/serve-out.mjs ${PORT} ${BASE_PATH}`;

// 画面の E2E テスト（e2e/*.spec.ts）。公開するものと同じファイル（静的書き出しの out/）を配信して確かめる
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  // 地図の移動のアニメーションを待たずに済むように、動きを減らす設定で開く
  use: { baseURL: url, contextOptions: { reducedMotion: "reduce" } },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // CI では、前のステップで作った out/（このあと公開するもの）をそのまま使う
    command: process.env.CI ? serve : `npm run build && ${serve}`,
    env: { GITHUB_PAGES: "true", SITE_URL: url },
    url,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});
