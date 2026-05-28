# リリースノート

## プロジェクト名

`train-map`

## 概要

指定した駅から、電車で一定時間以内に到達できる駅を地図上に表示する Web アプリです。

現在は MVP 開発中です。最終的には関東全体を対象にする想定ですが、現時点では小規模な駅データを使って、地図表示・駅入力・到達可能駅探索ロジック・結果表示までを実装しています。

---

## 現在のバージョン

`v0.1.0 - MVP基礎実装`

---

## 実装済み機能

### 1. Next.js プロジェクト作成

Next.js アプリを作成済みです。

```bash
npx create-next-app@latest train-map
```

使用構成:

- Next.js
- React
- TypeScript
- Tailwind CSS
- App Router
- npm

---

### 2. Leaflet による地図表示

OpenStreetMap を利用した地図表示を実装済みです。

使用ライブラリ:

- `leaflet`
- `react-leaflet`
- `@types/leaflet`

インストールコマンド:

```bash
npm install leaflet react-leaflet
npm install -D @types/leaflet
```

地図表示処理は `components/Map.tsx` に分離しています。

---

### 3. Leaflet CSS 問題の解決

地図タイルが崩れて表示される問題を修正済みです。

`app/globals.css` に以下を追加しています。

```css
@import "leaflet/dist/leaflet.css";
@import "tailwindcss";
```

---

### 4. Next.js 16 / Turbopack 問題の回避

開発時に CPU・メモリ使用率が急上昇する問題が発生したため、Turbopack ではなく Webpack で起動するように変更しました。

`package.json` の `scripts.dev` は以下の想定です。

```json
"scripts": {
  "dev": "next dev --webpack"
}
```

補足:

- Next.js 16 では Turbopack が標準利用される場合があります。
- Leaflet / React-Leaflet との組み合わせで開発時に不安定になることがあったため、現時点では `--webpack` を使用しています。

---

### 5. 入力 UI 作成

画面右上に駅名入力フォームを配置済みです。

現在の UI:

```txt
右上の白いボックス
- 駅名入力欄
- 10分で行ける駅ボタン
- 到達可能駅一覧
```

---

### 6. 駅間データ作成

`data/stations.json` を作成済みです。

役割:

```txt
駅同士のつながりと所要時間を管理する
```

例:

```json
[
  { "from": "大宮", "to": "さいたま新都心", "time": 3 },
  { "from": "さいたま新都心", "to": "与野", "time": 2 },
  { "from": "与野", "to": "北浦和", "time": 3 },
  { "from": "北浦和", "to": "浦和", "time": 3 }
]
```

---

### 7. 駅座標データ作成

`data/stationLocations.json` を作成済みです。

役割:

```txt
駅名と緯度経度を対応させる
```

例:

```json
{
  "大宮": [35.9066, 139.6238],
  "さいたま新都心": [35.8939, 139.6336],
  "与野": [35.8843, 139.6390],
  "北浦和": [35.8721, 139.6460],
  "浦和": [35.8585, 139.6572]
}
```

---

### 8. 到達可能駅探索ロジック実装

`lib/search.ts` を作成済みです。

役割:

```txt
指定駅から指定時間以内に到達可能な駅を計算する
```

実装済み関数:

```ts
getReachableStations(edges, start, maxTime)
```

戻り値例:

```ts
{
  "大宮": 0,
  "さいたま新都心": 3,
  "与野": 5,
  "北浦和": 8
}
```

---

### 9. 到達可能駅の画面表示

`getReachableStations()` の結果を `reachableStations` state に保存し、画面右上の UI 内に表示しています。

表示例:

```txt
到達可能駅
大宮：0分
さいたま新都心：3分
与野：5分
北浦和：8分
```

---

## 現在の到達状態

```txt
地図表示 ✅
駅名入力 ✅
駅間データ読み込み ✅
到達可能駅計算 ✅
console出力 ✅
画面表示 ✅
駅座標データ作成 ✅
複数マーカー表示の準備 ✅
```

---

## 未実装機能

```txt
到達可能駅を地図上に複数マーカー表示
駅ごとの Popup 表示
時間指定 UI 10分 / 20分 / 30分
駅名の候補表示
「大宮駅」と「大宮」の表記ゆれ対応
路線データの拡張
関東全体対応
到達範囲の円・色分け表示
```

---

## 次回実装予定

次に実装する内容:

```txt
reachableStations の結果
↓
stationLocations.json と照合
↓
stationMarkers を生成
↓
Map.tsx に渡す
↓
到達可能駅を地図上に Marker と Popup で表示
```

---

## 注意点

### 入力駅名は完全一致

現在は以下のような表記ゆれには対応していません。

```txt
大宮
大宮駅
JR大宮
おおみや
```

`stations.json` に `"大宮"` と書いてある場合、入力も `大宮` にする必要があります。

---

### Chrome 拡張由来の Console エラー

以下のエラーが出る場合があります。

```txt
Uncaught (in promise) Error:
A listener indicated an asynchronous response by returning true,
but the message channel closed before a response was received
```

このエラーは多くの場合 Chrome 拡張機能由来です。`page.tsx` や `Map.tsx` の行番号が出ていなければ、基本的にアプリ本体の問題ではありません。

---

### `data` と `date` のスペルミスに注意

一度発生した問題です。

正しいフォルダ名:

```txt
data
```

間違い:

```txt
date
```

import は以下の形です。

```ts
import edges from "../data/stations.json";
```
