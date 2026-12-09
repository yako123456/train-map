# Train Map - 電車で行ける駅マップ

出発駅と時間（1〜180分）を入力すると、首都圏（東京・神奈川・埼玉・千葉）で、電車を使ってその時間内に行ける駅を地図上に表示する Web アプリです。

**デモ:** GitHub Pages で公開しています（リポジトリの About 欄のリンクから開けます）。

## 機能

- 出発駅（「東京」「新宿駅」など）と時間を入力して、到達できる駅を地図と一覧に表示（出発駅は一覧に含めず、地図で黒い点で表示）
- 駅名の入力候補（漢字・ひらがな・カタカナで検索）、現在地から一番近い駅で検索（位置情報はブラウザの中だけで使い、外部には送りません）
- 一覧や地図の駅を選ぶと、出発駅からの経路（乗る路線・乗り換え駅・直通運転）を一覧と地図の線で表示。一覧には乗り換え回数も表示
- 駅の色分け: JR のみ / JR 以外のみ / 両方が乗り入れる駅
- 乗り換え時間の加算と、同じ会社の直通運転（山手線・上野東京ラインなど）の考慮
- 条件の変更: 乗り換え時間（3/5/10分）、路線（すべて / JR のみ / JR 以外のみ / 地下鉄を除く）
- スマホでは検索パネルを閉じて地図を広く見られる
- 同じ名前の駅（赤坂・霞ヶ関など）は路線名つきの候補から選択

## 所要時間について

所要時間は時刻表ではなく、**駅間の線路距離から推定した目安**です。

- 停車・加減速ぶんの固定時間（1分）＋ 距離 ÷ 走行速度（JR・私鉄 70km/h、地下鉄・山手線 45km/h、路面電車 20km/h など）
- 各駅停車相当。快速・特急、待ち時間、運行本数は考慮していません
- 乗り換え 1 回につき 5 分（変更可）を加算します。同じ会社の直通運転は乗り換えなしとして扱います
- 地図の経路の線は駅と駅を直線で結んだもので、実際の線路の形ではありません。線の色は区間を見分けるためのもので、各路線の公式の路線カラーではありません
- 新幹線は除外しています

実際の所要時間とは異なることがあります。

## 使用技術

- [Next.js](https://nextjs.org/)（App Router・静的書き出し）/ React / TypeScript
- [Leaflet](https://leafletjs.com/) / [React Leaflet](https://react-leaflet.js.org/)
- Tailwind CSS
- GitHub Actions + GitHub Pages（デプロイ）
- 経路探索: 「駅・乗ってきた路線・来た駅」を状態にしたダイクストラ法（`lib/search.ts`）

## 開発

```bash
npm ci
npm run dev     # http://localhost:3000
npm test        # 単体テスト（Node.js 22.18 以上。lib/*.test.ts）
npm run test:e2e  # 画面の E2E テスト（Playwright。初回は npx playwright install chromium が必要）
npm run lint
npm run build
```

`main` ブランチへの push で GitHub Actions が lint・テスト・E2E テスト・ビルドを行い、GitHub Pages にデプロイします。プルリクエストでも同じチェックを行います（デプロイはしません）。
ビルド時に公開先の URL（`SITE_URL`）を渡し、SNS 用のプレビュー画像（`app/opengraph-image.jpg`）の URL を作ります。

### 鉄道データの作り直し

`data/railway.json` は国土数値情報の鉄道データから生成しています。

1. [国土数値情報 鉄道データ（N02）](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2024.html) から `N02-24_GML.zip` をダウンロードして展開
2. `node scripts/build-railway-data.mjs <展開したフォルダ>/UTF-8`

駅の読み仮名 `data/station-kana.json` は Wikidata から取得しています。`data/railway.json` を作り直したら、続けて `node scripts/build-station-kana.mjs` を実行してください（Wikidata に読みがない駅は、スクリプト内の `MANUAL_KANA` で補っています）。

## クレジット

- 鉄道データ: 「[国土数値情報（鉄道データ）](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2024.html)」2024年版（国土交通省）を加工して作成（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)）
  - 加工内容: 一都三県周辺の駅・路線の抽出、同名で近い駅の統合、駅間所要時間の推定、直通運転の設定
- 駅の読み仮名: [Wikidata](https://www.wikidata.org/)（[CC0](https://creativecommons.org/publicdomain/zero/1.0/)）の「仮名表記」を駅名・座標で突き合わせて使用（一部は手動で補完）
- 地図: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors（ODbL）
  - SNS 用のプレビュー画像（`app/opengraph-image.jpg`）は本アプリの画面のスクリーンショットで、OpenStreetMap の地図を含みます
- ライブラリ: Leaflet（BSD-2-Clause）、React Leaflet（Hippocratic License 2.1）、Next.js・React（MIT）

本アプリは個人の制作物で、国土交通省・鉄道事業者とは関係ありません。

## ライセンス

ソースコードは [MIT License](LICENSE) です。`data/railway.json` は上記のとおり CC BY 4.0 のデータを加工したもので、利用する場合は出典の表示が必要です。
