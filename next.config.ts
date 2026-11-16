import type { NextConfig } from "next";

// GitHub Pages では https://<user>.github.io/train-map/ 配下で配信されるため、
// Pages 用ビルド時（GITHUB_PAGES=true）だけ静的書き出しと basePath を有効にする。
const isGithubPages = process.env.GITHUB_PAGES === "true";

const nextConfig: NextConfig = isGithubPages
  ? {
      output: "export",
      basePath: "/train-map",
      images: { unoptimized: true },
    }
  : {};

export default nextConfig;
