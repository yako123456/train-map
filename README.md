# Train Map - 電車で行ける駅マップ

出発駅と時間（1〜180分）を入力すると、首都圏（東京・神奈川・埼玉・千葉とその周辺）で、電車を使ってその時間内に行ける駅を地図に表示する Web アプリです。

**デモ:** https://yako123456.github.io/train-map/

![東京駅から40分以内に行ける駅と、二子玉川までの経路を表示した画面](app/opengraph-image.jpg)

## 機能

- 出発駅と時間から、行ける駅を地図と一覧に表示（駅の色は、JR のみ / JR 以外のみ / 両方 で分けています）
- 駅を選ぶと、出発駅からの経路を表示（乗る路線・区間ごとの時間・乗り換え・直通運転・徒歩）
- 駅名は漢字・ひらがな・カタカナのどれでも入力でき、候補から選べます。「霞が関」「霞ヶ関」のような書き方の違いも区別しません
- 現在地から一番近い駅を出発駅にして検索（位置情報はブラウザの中だけで使い、外部には送りません）
- 条件の変更: 乗り換え 1 回の時間（3 / 5 / 10分）、使う路線（すべて / JR のみ / JR 以外のみ / 地下鉄を除く）
- スマホ対応（検索パネルを閉じて、地図を広く見られます）

## 所要時間について

所要時間は時刻表ではなく、**線路の距離から推定した目安**です。

- 駅から駅までの時間 = 停車・加減速のぶん 1.2 分 + 距離 ÷ 路線ごとの速さ
- 平日昼間の実際の時間（179 区間）と比べて、差は平均で約 4% です（`npm test` で確かめています）
- 急行・快速などは、追加料金がいらず、昼間に 1 時間に 1 本以上あるもののうち、各駅停車との差が大きいもの（JR中央線の中央特快、東急東横線の特急、京急本線の快特など 34 種類）を使います
- 乗り換え 1 回につき 5 分（変更できます）を足します。直通運転は乗り換えに数えません
- 名前の違う駅どうしでも、直線で 500m 以内なら、歩いて乗り換えられるものとしています（北朝霞と朝霞台など）

次のものは考えに入れていません。

- 電車を待つ時間・運行本数・時間帯による違い
- 新幹線と、特急券などが必要な列車
- 運休中の区間（2026年12月25日の時点）: いすみ鉄道の全線、JR久留里線の久留里〜上総亀山、小湊鐵道の高滝〜上総中野

地図の経路は駅と駅を直線で結んだもので、線路の形とは違います。線の色は区間を見分けるためのもので、路線の公式の色ではありません。

## 使用技術

- [Next.js](https://nextjs.org/)（App Router・静的書き出し）/ React / TypeScript / Tailwind CSS
- [Leaflet](https://leafletjs.com/) / [React Leaflet](https://react-leaflet.js.org/)
- 経路探索: 「駅・乗ってきた路線・来た駅」を状態にしたダイクストラ法（[`lib/search.ts`](lib/search.ts)）。ブラウザの中だけで計算し、サーバーは使いません
- テスト: Node.js の `node:test`、Playwright
- GitHub Actions + GitHub Pages（デプロイ）

## 開発

Node.js 22.18 以上が必要です。

```bash
npm ci
npm run dev        # 開発サーバー（http://localhost:3000）
npm run lint
npm run typecheck  # 型のチェック
npm test           # 単体テストと、路線データのテスト
npm run test:e2e   # 画面の E2E テスト（初回は npx playwright install chromium が必要）
```

プルリクエストを作ると、GitHub Actions が lint・テスト・ビルド・E2E テストを行います。`main` ブランチに入ると、同じチェックの後に GitHub Pages へデプロイします。

### 路線データ

国土数値情報の鉄道データ（N02）は「正式な路線名」と「線路のつながり」のデータなので、実際に走っている列車の形に直して使っています（たとえば、正式な路線名では山手線は品川〜新宿〜田端だけです）。

| ファイル | 内容 |
|---|---|
| `data/n02-network.json` | N02 から取り出した、駅と駅間の距離 |
| `scripts/railway/rules.mjs` | 路線名・停車駅・直通運転・速さなどのルール（手で書いたもの） |
| `data/railway.json` | 上の 2 つから作る、アプリが使うデータ |
| `data/station-kana.json` | Wikidata から取った、駅の読み仮名 |

- 路線名・停車駅・直通運転・速さなどを直すとき: `rules.mjs` を直して `node scripts/build-railway-data.mjs` を実行します。ルールとデータが食い違うと、エラーで止まります
- N02 の年度を更新するとき: [国土数値情報 鉄道データ（N02）](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2024.html) の ZIP をダウンロードして展開し、`node scripts/build-railway-data.mjs <展開したフォルダ>/UTF-8` を実行します
- 駅が増えたり減ったりしたとき: 続けて `node scripts/build-station-kana.mjs` を実行します（Wikidata に読みがない駅は、スクリプトの `MANUAL_KANA` に足します）

## クレジット

- 鉄道データ: 「[国土数値情報（鉄道データ）](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2024.html)」2024年版（国土交通省）を加工して作成（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)）
  - 加工内容: 一都三県周辺の駅・路線の抽出、同じ名前で近い駅の統合、駅名の文字の統一、路線名と停車駅の変更、急行などと直通運転・徒歩での乗り換えの追加、所要時間の推定
- 駅の読み仮名: [Wikidata](https://www.wikidata.org/)（[CC0](https://creativecommons.org/publicdomain/zero/1.0/)）の「仮名表記」を、駅名と座標で突き合わせて使用（一部は手動で補完）
- 地図: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors（ODbL）
  - 画面の画像（`app/opengraph-image.jpg`）は本アプリのスクリーンショットで、OpenStreetMap の地図を含みます
- ライブラリ: Leaflet（BSD-2-Clause）、React Leaflet（Hippocratic License 2.1）、Next.js・React（MIT）

本アプリは個人の制作物で、国土交通省・鉄道事業者とは関係ありません。

## ライセンス

ソースコードは [MIT License](LICENSE) です。`data/n02-network.json` と `data/railway.json` は、上記のとおり CC BY 4.0 のデータを加工したものなので、利用する場合は出典の表示が必要です。
