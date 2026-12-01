# 今後の機能案（ロードマップ）

作業の引き継ぎ用メモ。どれも「サーバーなし（GitHub Pages の静的サイト）のまま作れるか」を重視している。

## 前提（現在の仕組み）

- データ: `data/railway.json`（国土数値情報 N02 2024年版を `scripts/build-railway-data.mjs` で加工、CC BY 4.0）
  - `stations`: 駅ID → `{ name, position: [緯度, 経度], kind: "jr" | "other" | "both" }`
  - `edges`: `{ from, to, line: "事業者名 路線名", time: 推定分 }`（無向）
  - `throughs`: 直通運転のルール
- 探索: `lib/search.ts` の `searchStations()`。状態「駅・乗ってきた路線・来た駅」でのダイクストラ法。各状態の 1 つ前を記録しておき、`route(駅ID)` で経路（区間の配列）を返す
- 路線の絞り込み: `lib/lines.ts`、URL の条件: `lib/share.ts`、待ち合わせ・色分け・徒歩圏: `lib/results.ts`、最寄り駅: `lib/geo.ts`
- 駅名検索・同名駅の表示名: `lib/stations.ts`
- 画面: `app/page.tsx`（入力・一覧・経路）、`components/Map.tsx`（Leaflet 地図）、`components/RouteView.tsx`（経路の表示）
- テスト: `npm test`（`lib/*.test.ts`、node:test）、`npm run test:e2e`（`e2e/*.spec.ts`、Playwright）。CI でも lint・test・E2E・build を実行
- Next.js は 16 系。書く前に `node_modules/next/dist/docs/` を確認すること（AGENTS.md）

## 実装済み

経路の表示 / 待ち合わせ駅探し / 所要時間での色分け・徒歩圏の表示 / 駅名の入力候補 / URL で結果を共有 / 現在地から最寄り駅 / 地図の駅から再検索 / 条件の調整（乗り換え時間・路線）/ 出発駅の強調表示 / OGP / 画面の E2E テスト

---

## 残っている案

| 案 | メモ | 作業量 |
|---|---|---|
| 経路の線を線路の形にする | 今は駅と駅を直線で結んでいる。N02 の `RailroadSection` の座標を駅間ごとに間引いて `railway.json` に入れれば線路に沿って描ける（ファイルサイズが増えるので間引き具合に注意） | 中 |
| ひらがな・ローマ字での駅名検索 | 読みは N02 に無いので、読みデータの出典とライセンスの確認が必要 | 小〜中 |
| 運行情報の表示（ODPT） | 下の注意を参照 | 大 |
| 快速・特急の考慮 | 時刻表データが必要。ODPT が前提になる（下の注意を参照） | 大 |

---

## ODPT を使う機能の注意

CLAUDE.md の「ODPT 利用ルール」を必ず守る。主な点:

- 使えるのは「公共交通オープンデータ基本ライセンス」などのデータだけ。チャレンジ限定ライセンス（JR東日本など）は使わない
- トークンはフロントエンドに置けない。GitHub Pages ではサーバー処理を置けないので、中継 API（Cloudflare Workers・Vercel Functions など）を別に用意する。中継 API は必要な項目だけ返す
- 動的データ: `dc:date` を表示し、`odpt:frequency` の間隔で自動更新し、`dct:valid` を過ぎたデータは表示しない
- フッターか About ページに ODPT の免責文を入れる。お問い合わせ先には公開用のメールアドレスを使う（個人のアドレスは使わない）
