# アーキテクチャ設計メモ

## プロジェクト名

`train-map`

## 目的

指定した駅から、電車で一定時間以内に到達できる駅を地図上に表示する Web アプリを作成することです。

現在は MVP として、以下を実現しています。

```txt
駅名入力
↓
駅間データから到達可能駅を計算
↓
結果を画面に表示
↓
次段階で地図上に複数マーカー表示
```

---

## 技術スタック

| 項目 | 使用技術 |
|---|---|
| フレームワーク | Next.js |
| UI | React |
| 言語 | TypeScript |
| 地図 | Leaflet / React-Leaflet |
| 地図タイル | OpenStreetMap |
| CSS | Tailwind CSS / inline style |
| データ | JSON |
| パッケージ管理 | npm |
| 実行環境 | Windows / localhost |

---

## 全体構成

```txt
train-map
├─ app
│  ├─ page.tsx
│  └─ globals.css
├─ components
│  └─ Map.tsx
├─ data
│  ├─ stations.json
│  └─ stationLocations.json
├─ lib
│  └─ search.ts
├─ public
├─ package.json
└─ tsconfig.json
```

---

## 各ファイルの責務

### `app/page.tsx`

画面全体を管理するメインページです。

主な責務:

```txt
駅名入力
検索ボタン表示
到達可能駅の計算
到達可能駅一覧の表示
Map コンポーネントへのデータ受け渡し
```

主な state:

```ts
const [station, setStation] = useState("");
const [position, setPosition] = useState<[number, number] | null>(null);
const [reachableStations, setReachableStations] = useState<Record<string, number>>({});
```

今後追加予定の state:

```ts
const [stationMarkers, setStationMarkers] = useState<StationMarker[]>([]);
const [maxTime, setMaxTime] = useState(10);
```

補足:

- `station` は入力中の駅名です。
- `position` は地図移動用の座標です。
- `reachableStations` は到達可能駅と所要時間の一覧です。

---

### `components/Map.tsx`

地図表示専用コンポーネントです。

主な責務:

```txt
Leaflet 地図表示
OpenStreetMap タイル表示
マーカー表示
Popup 表示
position 変更時の地図移動
```

注意点:

```txt
Next.js App Router では Leaflet を SSR させないこと
Map は dynamic import で ssr:false にすること
Leaflet CSS は app/globals.css で読み込むこと
HMR 対策として MapContainer に key を付けること
```

`app/page.tsx` 側では以下のように読み込む想定です。

```ts
const Map = dynamic(() => import("../components/Map"), { ssr: false });
```

---

### `data/stations.json`

駅間データを管理します。

役割:

```txt
駅同士の接続関係
駅間の所要時間
```

形式:

```json
[
  {
    "from": "大宮",
    "to": "さいたま新都心",
    "time": 3
  }
]
```

これはグラフ構造のエッジに相当します。

```txt
from → 始点
to → 終点
time → 重み
```

---

### `data/stationLocations.json`

駅座標データを管理します。

役割:

```txt
駅名から地図上の座標を取得する
```

形式:

```json
{
  "大宮": [35.9066, 139.6238]
}
```

今後、地図上に到達可能駅を複数マーカー表示する際に使用します。

---

### `lib/search.ts`

到達可能駅探索ロジックを管理します。

主な責務:

```txt
stations.json をグラフに変換
指定駅から指定時間以内に行ける駅を探索
駅ごとの最短到達時間を返す
```

現在のアルゴリズム:

```txt
簡易ダイクストラ / BFS 風探索
```

現在の小規模データでは問題ありません。

将来的な改善案:

```txt
優先度付きキューを使った本格ダイクストラ
乗換コスト追加
路線別速度・待ち時間考慮
快速 / 各駅停車の区別
```

---

## データの流れ

現在の処理フロー:

```txt
ユーザーが駅名を入力
↓
「10分で行ける駅」ボタンをクリック
↓
getReachableStations(edges, station, 10)
↓
到達可能駅一覧を取得
↓
setReachableStations(result)
↓
画面右上に一覧表示
```

次回実装予定の処理フロー:

```txt
reachableStations の駅名一覧
↓
stationLocations.json で座標を取得
↓
stationMarkers に変換
↓
Map.tsx に渡す
↓
地図上に Marker と Popup を表示
```

---

## 主要ロジック

### `lib/search.ts`

```ts
type Edge = {
  from: string;
  to: string;
  time: number;
};

export function getReachableStations(
  edges: Edge[],
  start: string,
  maxTime: number
) {
  const graph: Record<string, { to: string; time: number }[]> = {};

  edges.forEach((e) => {
    if (!graph[e.from]) graph[e.from] = [];
    if (!graph[e.to]) graph[e.to] = [];

    graph[e.from].push({ to: e.to, time: e.time });
    graph[e.to].push({ to: e.from, time: e.time });
  });

  const visited: Record<string, number> = {};
  const queue: { station: string; time: number }[] = [
    { station: start, time: 0 },
  ];

  visited[start] = 0;

  while (queue.length > 0) {
    const current = queue.shift()!;

    for (const next of graph[current.station] || []) {
      const newTime = current.time + next.time;

      if (newTime <= maxTime) {
        if (
          visited[next.to] === undefined ||
          visited[next.to] > newTime
        ) {
          visited[next.to] = newTime;
          queue.push({ station: next.to, time: newTime });
        }
      }
    }
  }

  return visited;
}
```

---

## 型設計

### 駅間データ

```ts
type Edge = {
  from: string;
  to: string;
  time: number;
};
```

### 到達可能駅

```ts
type ReachableStations = Record<string, number>;
```

例:

```ts
{
  "大宮": 0,
  "さいたま新都心": 3,
  "与野": 5
}
```

### 次回追加予定: 地図マーカー用データ

```ts
type StationMarker = {
  name: string;
  time: number;
  position: [number, number];
};
```

例:

```ts
{
  name: "大宮",
  time: 0,
  position: [35.9066, 139.6238]
}
```

---

## Next.js / Leaflet 周りの注意点

### SSR 対策

Leaflet はブラウザの `window` や `document` に依存するため、Next.js の SSR と相性が悪いです。

そのため、`Map` コンポーネントは以下のように dynamic import で読み込んでいます。

```ts
const Map = dynamic(() => import("../components/Map"), { ssr: false });
```

---

### CSS 読み込み

Leaflet の CSS は `app/globals.css` で読み込みます。

```css
@import "leaflet/dist/leaflet.css";
@import "tailwindcss";
```

コンポーネント内で CSS を読み込むと、環境によって地図タイルが崩れる場合があります。

---

### HMR 対策

開発中に React-Leaflet が古い DOM 参照を持ってしまい、以下のようなエラーが出る場合があります。

```txt
Cannot read properties of undefined (reading 'appendChild')
```

そのため、`MapContainer` に `key` を付けて再マウントできる構成にしています。

---

### Turbopack 回避

開発時に Turbopack で PC が非常に重くなったため、現時点では Webpack を使います。

```json
"dev": "next dev --webpack"
```

---

## 現在の制約

### 1. 入力駅名は完全一致

現在は表記ゆれに対応していません。

例:

```txt
大宮     → OK
大宮駅   → NG の可能性あり
おおみや → NG
```

---

### 2. 外部 API は主機能に未接続

`page.tsx` に Nominatim API を使った `searchStation` 関数がある場合がありますが、現時点では到達可能駅探索の主機能には接続していません。

今後は外部 API より、`stationLocations.json` を使った安定動作を優先します。

---

### 3. 路線データは小規模

現在は京浜東北線の一部のような小規模データのみです。

今後、以下の順で拡張する想定です。

```txt
京浜東北線の一部
↓
京浜東北線全体
↓
JR主要路線
↓
関東全体
```

---

## 次回実装する内容

次に実装する内容は以下です。

```txt
1. page.tsx に stationLocations.json を import
2. StationMarker 型を定義
3. stationMarkers state を追加
4. reachableStations から stationMarkers を生成
5. Map.tsx に stationMarkers を渡す
6. Map.tsx で Marker と Popup を複数表示
```

完成イメージ:

```txt
大宮 と入力
↓
10分で行ける駅 をクリック
↓
右上に到達可能駅一覧を表示
↓
地図上に大宮・さいたま新都心・与野・北浦和などのマーカーを表示
↓
マーカークリックで駅名と到達時間を表示
```
