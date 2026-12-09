// 国土数値情報「鉄道データ（N02）」から、首都圏の駅と駅間の推定所要時間を作るスクリプト
//
// 使い方:
//   1. https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2024.html から N02-24_GML.zip をダウンロードして展開
//   2. node scripts/build-railway-data.mjs <展開したフォルダ>/UTF-8
//   → data/railway.json が生成される
//
// 出典: 国土数値情報（鉄道データ）2024年版（国土交通省）を加工して作成（CC BY 4.0）

import fs from "node:fs";
import path from "node:path";

const inputDir = process.argv[2];
if (!inputDir) {
  console.error("使い方: node scripts/build-railway-data.mjs <N02 の UTF-8 フォルダ>");
  process.exit(1);
}

// 一都三県（東京・神奈川・埼玉・千葉）をおおまかに囲む範囲 [経度, 緯度]
const BBOX = { minLon: 138.9, maxLon: 140.9, minLat: 34.9, maxLat: 36.3 };

// 乗り換え以外の所要時間の推定: 停車・加減速ぶんの固定時間 + 距離 / 走行速度
const BASE_MINUTES = 1.0;

// 地下鉄と山手線は、カーブ・混雑・駅間の短さで郊外より遅いため別の速度にする
const URBAN_SPEED_KMH = 45;
function isUrbanLine(operator, railwayClass, lineName) {
  if (operator === "東日本旅客鉄道" && lineName === "山手線") return true;
  if (operator === "東京地下鉄") return true; // 東京メトロ
  if (operator === "東京都" && railwayClass === "12") return true; // 都営地下鉄（荒川線・日暮里舎人ライナーは除く）
  if (operator === "横浜市") return true; // 横浜市営地下鉄
  return false;
}

function speedKmh(operator, railwayClass, lineName) {
  if (isUrbanLine(operator, railwayClass, lineName)) return URBAN_SPEED_KMH;
  switch (railwayClass) {
    case "11": // JR 普通鉄道
    case "12": // JR 以外の普通鉄道（地下鉄含む）
      return 70;
    case "13": // 鋼索鉄道（ケーブルカー）
      return 15;
    case "21": // 軌道（路面電車）
      return 20;
    default: // モノレール・新交通システムなど
      return 40;
  }
}

const readGeoJson = (name) =>
  JSON.parse(fs.readFileSync(path.join(inputDir, name), "utf8")).features;

const inBox = ([lon, lat]) =>
  lon > BBOX.minLon && lon < BBOX.maxLon && lat > BBOX.minLat && lat < BBOX.maxLat;

const coordKey = ([lon, lat]) => `${lon},${lat}`;

function distanceKm([lon1, lat1], [lon2, lat2]) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

// 普通運賃だけでは乗れない路線（新幹線）は除外する
// ※ 特急は在来線の上を走るため路線単位では区別できない。所要時間は各駅停車相当で推定している
const isExcludedLine = (props) => props.N02_003.includes("新幹線");

// JR かどうか（東日本旅客鉄道・東海旅客鉄道など）
const isJR = (props) => props.N02_004.includes("旅客鉄道");

const isTarget = (f) => f.geometry.coordinates.some(inBox) && !isExcludedLine(f.properties);
const stationFeatures = readGeoJson("N02-24_Station.geojson").filter(isTarget);
const sectionFeatures = readGeoJson("N02-24_RailroadSection.geojson").filter(isTarget);

// 座標のリストから中心を求める
function centerOf(coordsList) {
  let lon = 0;
  let lat = 0;
  for (const [x, y] of coordsList) {
    lon += x;
    lat += y;
  }
  return [lon / coordsList.length, lat / coordsList.length];
}

// 元データのグループコードごとに、名前と座標を集める
const rawGroups = {};
for (const f of stationFeatures) {
  const id = f.properties.N02_005g;
  if (!rawGroups[id]) {
    rawGroups[id] = { name: f.properties.N02_005, coords: [], jr: false, other: false };
  }
  rawGroups[id].coords.push(...f.geometry.coordinates);
  if (isJR(f.properties)) rawGroups[id].jr = true;
  else rawGroups[id].other = true;
}

// 同じ名前で近くにある駅は 1 つの駅にまとめる（例: JR 東京駅と丸ノ内線 東京駅）
// 元データは 300m 以内しか同じグループにしないため、乗り換えができなくなるのを防ぐ
const MERGE_DISTANCE_KM = 1.0;
const stationIdOf = {}; // 元のグループコード -> まとめた後の駅ID
const groupsByName = {};
for (const [id, g] of Object.entries(rawGroups)) {
  (groupsByName[g.name] ??= []).push(id);
}
for (const ids of Object.values(groupsByName)) {
  for (const id of ids) {
    const center = centerOf(rawGroups[id].coords);
    const target = ids.find(
      (other) =>
        stationIdOf[other] === other &&
        distanceKm(center, centerOf(rawGroups[other].coords)) <= MERGE_DISTANCE_KM
    );
    stationIdOf[id] = target ?? id;
  }
}

// 駅: 名前、代表座標 [緯度, 経度]、乗り入れ事業者の種類
//   kind: "jr" = JR のみ / "other" = JR 以外のみ / "both" = 両方
const stations = {};
const merged = {};
for (const [id, g] of Object.entries(rawGroups)) {
  const sid = stationIdOf[id];
  merged[sid] ??= { name: g.name, coords: [], jr: false, other: false };
  merged[sid].coords.push(...g.coords);
  merged[sid].jr ||= g.jr;
  merged[sid].other ||= g.other;
}
for (const [sid, m] of Object.entries(merged)) {
  const [lon, lat] = centerOf(m.coords);
  stations[sid] = {
    name: m.name,
    position: [Number(lat.toFixed(5)), Number(lon.toFixed(5))],
    kind: m.jr && m.other ? "both" : m.jr ? "jr" : "other",
  };
}

// 路線ごとに、座標をノードとした線路のグラフを作る
const lines = {};
const lineOf = (props) => {
  const key = `${props.N02_004}|${props.N02_003}`;
  if (!lines[key]) {
    lines[key] = {
      name: `${props.N02_004} ${props.N02_003}`,
      operator: props.N02_004,
      railwayClass: props.N02_001,
      lineName: props.N02_003,
      adjacency: new Map(), // coordKey -> [{ to, km }]
      stationAt: new Map(), // coordKey -> 駅ID
    };
  }
  return lines[key];
};

function addPolyline(line, coords) {
  for (let i = 0; i + 1 < coords.length; i++) {
    const a = coordKey(coords[i]);
    const b = coordKey(coords[i + 1]);
    const km = distanceKm(coords[i], coords[i + 1]);
    if (!line.adjacency.has(a)) line.adjacency.set(a, []);
    if (!line.adjacency.has(b)) line.adjacency.set(b, []);
    line.adjacency.get(a).push({ to: b, km });
    line.adjacency.get(b).push({ to: a, km });
  }
}

for (const f of sectionFeatures) addPolyline(lineOf(f.properties), f.geometry.coordinates);
for (const f of stationFeatures) {
  const line = lineOf(f.properties);
  addPolyline(line, f.geometry.coordinates);
  const sid = stationIdOf[f.properties.N02_005g];
  for (const c of f.geometry.coordinates) line.stationAt.set(coordKey(c), sid);
}

// 各駅から線路をたどり、最初にぶつかった別の駅を「隣の駅」とする（ダイクストラ法）
function findNeighbors(line, startId) {
  const dist = new Map();
  const queue = [];
  for (const [key, id] of line.stationAt) {
    if (id === startId) {
      dist.set(key, 0);
      queue.push({ key, km: 0 });
    }
  }
  const neighbors = new Map(); // 駅ID -> km
  while (queue.length > 0) {
    queue.sort((a, b) => a.km - b.km);
    const { key, km } = queue.shift();
    if (km > dist.get(key)) continue;

    const here = line.stationAt.get(key);
    if (here !== undefined && here !== startId) {
      if (!neighbors.has(here) || neighbors.get(here) > km) neighbors.set(here, km);
      continue; // 別の駅に着いたら、その先には進まない
    }
    for (const next of line.adjacency.get(key) ?? []) {
      const nextKm = km + next.km;
      if (!dist.has(next.to) || dist.get(next.to) > nextKm) {
        dist.set(next.to, nextKm);
        queue.push({ key: next.to, km: nextKm });
      }
    }
  }
  return neighbors;
}

const edges = [];
for (const line of Object.values(lines)) {
  const stationIds = new Set(line.stationAt.values());
  const seen = new Set();
  for (const from of stationIds) {
    for (const [to, km] of findNeighbors(line, from)) {
      const pairKey = [from, to].sort().join("-");
      if (seen.has(pairKey)) continue;
      seen.add(pairKey);
      const speed = speedKmh(line.operator, line.railwayClass, line.lineName);
      const minutes = BASE_MINUTES + (km / speed) * 60;
      edges.push({
        from,
        to,
        line: line.name,
        time: Number(minutes.toFixed(1)),
      });
    }
  }
}

// 乗り換えなしで乗り続けられる路線の組み合わせ（同じ会社の直通運転）
// 正式路線名は運行系統と違う（例: 山手線は東京駅では「東海道線」「東北線」になる）ため、
// ここに挙げた組み合わせでは乗り換え時間を足さない。
// 直通する向きが決まっているので、路線ごとに「どの隣の駅から／へ」続くかも指定する（空配列は「どの隣の駅でも」）。
// 例: 神田で中央線（御茶ノ水から）→ 東北線（東京へ）は直通だが、東北線（上野へ）は乗り換え
// 書式: [駅名, 会社名, 路線A, 路線A側の隣の駅, 路線B, 路線B側の隣の駅, 運行系統の例]
const THROUGH_SERVICES = [
  // JR 東日本
  ["東京", "東日本旅客鉄道", "東海道線", ["新橋", "有楽町"], "東北線", ["神田"], "山手線・京浜東北線・上野東京ライン"],
  ["東京", "東日本旅客鉄道", "東海道線", ["新橋"], "総武線", ["新日本橋"], "横須賀線・総武快速線"],
  ["神田", "東日本旅客鉄道", "中央線", ["御茶ノ水"], "東北線", ["東京"], "中央線快速"],
  ["品川", "東日本旅客鉄道", "山手線", ["大崎"], "東海道線", ["高輪ゲートウェイ", "新橋"], "山手線"],
  ["田端", "東日本旅客鉄道", "山手線", ["駒込"], "東北線", ["西日暮里"], "山手線"],
  ["日暮里", "東日本旅客鉄道", "常磐線", ["三河島"], "東北線", ["鶯谷", "上野"], "常磐線"],
  ["池袋", "東日本旅客鉄道", "山手線", ["目白"], "赤羽線", ["板橋"], "埼京線"],
  ["赤羽", "東日本旅客鉄道", "赤羽線", ["十条"], "東北線", ["北赤羽"], "埼京線"],
  ["大宮", "東日本旅客鉄道", "東北線", ["さいたま新都心"], "高崎線", ["宮原"], "高崎線"],
  ["大宮", "東日本旅客鉄道", "東北線", ["北与野"], "川越線", ["日進"], "埼京線・川越線"],
  ["御茶ノ水", "東日本旅客鉄道", "中央線", ["水道橋"], "総武線", ["秋葉原"], "中央・総武線各駅停車"],
  ["横浜", "東日本旅客鉄道", "東海道線", ["東神奈川"], "根岸線", ["桜木町"], "京浜東北線"],
  ["大船", "東日本旅客鉄道", "東海道線", ["戸塚"], "横須賀線", ["北鎌倉"], "横須賀線"],
  ["立川", "東日本旅客鉄道", "中央線", ["国立"], "青梅線", ["西立川"], "青梅線"],
  ["拝島", "東日本旅客鉄道", "青梅線", ["昭島"], "五日市線", ["熊川"], "五日市線"],
  ["千葉", "東日本旅客鉄道", "総武線", ["西千葉"], "外房線", ["本千葉"], "外房線"],
  ["佐倉", "東日本旅客鉄道", "総武線", ["物井"], "成田線", ["酒々井"], "成田線"],
  ["蘇我", "東日本旅客鉄道", "京葉線", ["千葉みなと"], "外房線", ["鎌取"], "京葉線"],
  ["蘇我", "東日本旅客鉄道", "京葉線", ["千葉みなと"], "内房線", ["浜野"], "京葉線"],
  ["我孫子", "東日本旅客鉄道", "常磐線", ["北柏"], "成田線", ["東我孫子"], "成田線"],
  ["西船橋", "東日本旅客鉄道", "京葉線", [], "武蔵野線", ["船橋法典"], "武蔵野線"],
  // 私鉄・地下鉄（同じ会社の路線間の直通）
  ["中野坂上", "東京地下鉄", "4号線丸ノ内線", ["西新宿"], "4号線丸ノ内線分岐線", ["中野新橋"], "丸ノ内線"],
  ["小竹向原", "東京地下鉄", "8号線有楽町線", ["氷川台"], "13号線副都心線", ["千川"], "副都心線"],
  ["関内", "横浜市", "1号線", ["伊勢佐木長者町"], "3号線", ["桜木町"], "ブルーライン"],
  ["京急蒲田", "京浜急行電鉄", "本線", ["梅屋敷"], "空港線", ["糀谷"], "空港線直通"],
  ["堀ノ内", "京浜急行電鉄", "本線", ["県立大学"], "久里浜線", ["新大津"], "久里浜線"],
  ["金沢八景", "京浜急行電鉄", "本線", ["金沢文庫"], "逗子線", ["六浦"], "逗子線"],
  ["青砥", "京成電鉄", "本線", ["京成高砂"], "押上線", ["京成立石"], "押上線直通"],
  ["京成高砂", "京成電鉄", "本線", ["青砥"], "成田空港線", ["東松戸"], "成田スカイアクセス線"],
  ["京成津田沼", "京成電鉄", "本線", ["谷津"], "千葉線", ["京成幕張本郷"], "千葉線"],
  ["調布", "京王電鉄", "京王線", ["布田"], "相模原線", ["京王多摩川"], "相模原線"],
  ["北野", "京王電鉄", "京王線", ["長沼"], "高尾線", ["京王片倉"], "高尾線"],
  ["相模大野", "小田急電鉄", "小田原線", ["町田"], "江ノ島線", ["東林間"], "江ノ島線"],
  ["新百合ヶ丘", "小田急電鉄", "小田原線", ["百合ヶ丘"], "多摩線", ["五月台"], "多摩線"],
  ["練馬", "西武鉄道", "池袋線", ["中村橋"], "西武有楽町線", ["新桜台"], "西武有楽町線"],
  ["小平", "西武鉄道", "新宿線", ["花小金井"], "拝島線", ["萩山"], "拝島線"],
  ["二俣川", "相模鉄道", "相鉄本線", ["鶴ヶ峰"], "相鉄いずみ野線", ["南万騎が原"], "いずみ野線"],
  ["日吉", "東急電鉄", "東横線", ["元住吉"], "東急新横浜線", ["新綱島"], "東急新横浜線"],
  ["東武動物公園", "東武鉄道", "伊勢崎線", ["姫宮"], "日光線", ["杉戸高野台"], "日光線"],
];

// 出力形式: [駅ID, 路線A, 路線A側の隣の駅ID[], 路線B, 路線B側の隣の駅ID[]]
const throughs = [];
for (const [stationName, operator, lineA, nbNamesA, lineB, nbNamesB] of THROUGH_SERVICES) {
  const sid = Object.keys(stations).find((id) => stations[id].name === stationName);
  const neighborIds = (lineFullName, names) => {
    const neighbors = edges
      .filter((e) => e.line === lineFullName && (e.from === sid || e.to === sid))
      .map((e) => (e.from === sid ? e.to : e.from));
    if (neighbors.length === 0) {
      throw new Error(`直通の設定がデータと合いません: ${stationName} に ${lineFullName} がありません`);
    }
    return names.map((name) => {
      const id = neighbors.find((n) => stations[n].name === name);
      if (!id) {
        throw new Error(`直通の設定がデータと合いません: ${stationName} の ${lineFullName} の隣に ${name} がありません`);
      }
      return id;
    });
  };
  if (!sid) throw new Error(`直通の設定がデータと合いません: 駅 ${stationName} がありません`);
  const nameA = `${operator} ${lineA}`;
  const nameB = `${operator} ${lineB}`;
  throughs.push([sid, nameA, neighborIds(nameA, nbNamesA), nameB, neighborIds(nameB, nbNamesB)]);
}

const output = {
  source: "国土数値情報（鉄道データ）2024年版（国土交通省）を加工して作成",
  license: "CC BY 4.0",
  stations,
  edges,
  throughs,
};

const outPath = path.join(import.meta.dirname, "..", "data", "railway.json");
fs.writeFileSync(outPath, JSON.stringify(output));
console.log(
  `駅 ${Object.keys(stations).length} / 駅間 ${edges.length} / 路線 ${Object.keys(lines).length} → ${outPath}`
);
