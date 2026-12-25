import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // テストの出力と、Claude Code の作業ツリー（リポジトリのコピーとビルド結果が入る）
    "test-results/**",
    "playwright-report/**",
    "blob-report/**",
    ".claude/**",
  ]),
]);

export default eslintConfig;
