@AGENTS.md

# Train Map

出発駅と時間を入力すると、首都圏で電車を使って行ける駅を地図に出す Web アプリ。サーバー処理のない静的サイトとして GitHub Pages で公開しているポートフォリオ（リポジトリも公開）。

## コマンド

- `npm run dev` … 開発サーバー（http://localhost:3000）
- `npm run lint` / `npm run typecheck` / `npm test` … コードやデータを変えたら 3 つとも実行する
- `npm run test:e2e` … 画面の E2E テスト。公開するものと同じ静的ファイル（`out/`）をビルドして操作するので、画面や設定を変えたら実行する
- `node scripts/build-railway-data.mjs` … `data/railway.json` を作り直す（`scripts/railway/rules.mjs` を変えたら必ず実行する。忘れると `npm test` が失敗する）
- `node scripts/build-station-kana.mjs` … 駅の読み仮名を Wikidata から取り直す（駅が増減したときだけ）

## 構成

- `app/page.tsx` … 画面の本体（検索条件と結果の状態）。部品は `components/`（`StationInput` 駅名の入力と候補、`ResultList` 一覧と経路、`Map` Leaflet の地図）
- `lib/` … 画面によらない処理。`search.ts` の経路探索（「駅・乗ってきた路線・来た駅」を状態にしたダイクストラ法）が中心。`railway.ts` が `data/` に型を付けて読み込む
- `data/` … 生成物なので手で編集しない
  - 国土数値情報 N02 →（`scripts/railway/extract-n02.mjs`）→ `n02-network.json` →（`rules.mjs` のルールを `build-network.mjs` で当てはめる）→ `railway.json`
- `docs/ROADMAP.md` … 今後の案と、**一度作って取り込まなかった機能**。機能を提案したり足したりする前に読む
- `docs/ODPT.md` … ODPT（公共交通オープンデータセンター）の利用ルール。今は使っていない。**ODPT に関わる作業をする前に必ず読んで守る**

## 注意点

- **`main` に push すると、GitHub Actions のチェックの後にそのまま公開される。** 変更はブランチとプルリクエストで確かめてから入れる
- リポジトリも公開しているので、アクセストークン・`.env`・個人のメールアドレスなどをコミットしない
- 路線名・停車駅・直通運転・所要時間の誤りは `rules.mjs` で直す。実際の列車を時刻表などで確かめ、確認した日付をコメントに書く。所要時間は `calibration.test.mjs` で実際の時間と比べている
- アプリ側の import は拡張子なし、`node --test` で動かすテストは `./search.ts` のように拡張子を付ける。テストから読み込む `lib/` のファイルどうしは型だけを import する（Node は拡張子なしの import を解決できない）
- `GITHUB_PAGES=true` のビルドだけ、静的書き出しと `basePath: /train-map` が有効になる
- 所要時間の仕組みや使い方を変えたら `README.md` も、見た目が大きく変わったら `app/opengraph-image.jpg`（1200×630 の画面の画像）も直す
