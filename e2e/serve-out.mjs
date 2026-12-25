// 静的書き出しの結果（out/）を、GitHub Pages と同じ URL の形（/train-map/ の下）で配信する。
// E2E テスト専用（playwright.config.ts から起動する）。
// 使い方: node e2e/serve-out.mjs <ポート> <basePath>
import { createReadStream, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";

const [port, basePath] = process.argv.slice(2);
const ROOT = resolve(import.meta.dirname, "..", "out");

const CONTENT_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
};

/** URL のパスに対応する out/ のファイル。なければ undefined */
function findFile(pathname) {
  if (!pathname.startsWith(`${basePath}/`)) return undefined;
  let file = resolve(ROOT, `.${pathname.slice(basePath.length)}`);
  // out/ の外は配信しない
  if (file !== ROOT && !file.startsWith(ROOT + sep)) return undefined;
  if (statSync(file, { throwIfNoEntry: false })?.isDirectory()) file = join(file, "index.html");
  return statSync(file, { throwIfNoEntry: false })?.isFile() ? file : undefined;
}

createServer((request, response) => {
  const { pathname } = new URL(request.url ?? "/", "http://localhost");
  const file = findFile(decodeURIComponent(pathname));
  if (!file) {
    response.writeHead(404).end("Not Found");
    return;
  }
  response.writeHead(200, {
    "Content-Type": CONTENT_TYPES[extname(file)] ?? "application/octet-stream",
  });
  createReadStream(file).pipe(response);
}).listen(Number(port), "localhost");
