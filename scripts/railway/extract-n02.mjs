// 国土数値情報「鉄道データ（N02）」の GeoJSON から、首都圏の駅と、線路でつながる駅間の距離を取り出す。
// ここでは元データの事実だけを扱い、路線名の言い換えや手直しは rules.mjs と build-network.mjs で行う。

import { distanceKm } from "./distance.mjs";

// 一都三県（東京・神奈川・埼玉・千葉）をおおまかに囲む範囲 [経度, 緯度]
const BBOX = { minLon: 138.9, maxLon: 140.9, minLat: 34.9, maxLat: 36.3 };

// 同じ名前で近くにある駅は 1 つの駅にまとめる（例: JR 東京駅と丸ノ内線 東京駅）
// 元データは 300m 以内しか同じグループにしないため、乗り換えができなくなるのを防ぐ
const MERGE_DISTANCE_KM = 1.0;

const inBox = ([lon, lat]) =>
  lon > BBOX.minLon && lon < BBOX.maxLon && lat > BBOX.minLat && lat < BBOX.maxLat;

// 普通運賃だけでは乗れない路線（新幹線）は除く
const isTarget = (f) =>
  f.geometry.coordinates.some(inBox) && !f.properties.N02_003.includes("新幹線");

// GeoJSON の座標は [経度, 緯度]、アプリの座標は [緯度, 経度]
const toPosition = ([lon, lat]) => [lat, lon];
const coordKey = ([lon, lat]) => `${lon},${lat}`;
const lineNameOf = (f) => `${f.properties.N02_004} ${f.properties.N02_003}`; // 事業者名 路線名
// 元データには、見た目が同じで文字コードが違う漢字（笹塚の「塚」）や半角の「･」があり、
// そのままではふつうに入力した駅名と一致しないため、標準の文字にそろえる
const stationNameOf = (f) => f.properties.N02_005.normalize("NFKC");

/**
 * @param stationFeatures N02-XX_Station.geojson の features
 * @param sectionFeatures N02-XX_RailroadSection.geojson の features
 * @returns { stations: { 駅ID: { name, position } }, edges: [{ from, to, line, km }] }
 */
export function extractNetwork(stationFeatures, sectionFeatures) {
  const stationTargets = stationFeatures.filter(isTarget);
  const { stations, stationIdOf } = mergeStations(stationTargets);

  // 路線ごとに、座標をノードとした線路のグラフを作る
  const lines = new Map();
  const lineOf = (f) => {
    const name = lineNameOf(f);
    // adjacency: 座標 -> [{ to, km }] / stationAt: 座標 -> 駅ID
    if (!lines.has(name)) lines.set(name, { adjacency: new Map(), stationAt: new Map() });
    return lines.get(name);
  };
  for (const f of sectionFeatures.filter(isTarget)) addPolyline(lineOf(f), f.geometry.coordinates);
  for (const f of stationTargets) {
    const line = lineOf(f);
    addPolyline(line, f.geometry.coordinates);
    const id = stationIdOf[f.properties.N02_005g];
    for (const c of f.geometry.coordinates) line.stationAt.set(coordKey(c), id);
  }

  const edges = [];
  for (const [name, line] of [...lines].sort(([a], [b]) => a.localeCompare(b, "ja"))) {
    const seen = new Set();
    for (const from of new Set(line.stationAt.values())) {
      for (const [to, km] of findNeighbors(line, from)) {
        const pair = [from, to].sort().join("-");
        if (seen.has(pair)) continue;
        seen.add(pair);
        edges.push({ from, to, line: name, km: Number(km.toFixed(2)) });
      }
    }
  }
  return { stations, edges };
}

/** 元データの駅（グループコード単位）を、同じ名前で近いものどうしまとめる */
function mergeStations(features) {
  const groups = new Map(); // グループコード -> { name, coords }
  for (const f of features) {
    const code = f.properties.N02_005g;
    if (!groups.has(code)) groups.set(code, { name: stationNameOf(f), coords: [] });
    groups.get(code).coords.push(...f.geometry.coordinates.map(toPosition));
  }

  const stationIdOf = {}; // グループコード -> まとめた後の駅ID（代表のグループコード）
  const members = new Map(); // 駅ID -> グループコードの一覧
  for (const [code, group] of groups) {
    const center = centerOf(group.coords);
    const id =
      [...members.keys()].find((other) => {
        const o = groups.get(other);
        return o.name === group.name && distanceKm(center, centerOf(o.coords)) <= MERGE_DISTANCE_KM;
      }) ?? code;
    stationIdOf[code] = id;
    members.set(id, [...(members.get(id) ?? []), code]);
  }

  const stations = {};
  for (const [id, codes] of [...members].sort(([a], [b]) => a.localeCompare(b))) {
    const [lat, lon] = centerOf(codes.flatMap((code) => groups.get(code).coords));
    stations[id] = {
      name: groups.get(id).name,
      position: [Number(lat.toFixed(5)), Number(lon.toFixed(5))],
    };
  }
  return { stations, stationIdOf };
}

function centerOf(positions) {
  const sum = positions.reduce(([a, b], [lat, lon]) => [a + lat, b + lon], [0, 0]);
  return sum.map((v) => v / positions.length);
}

function addPolyline(line, coords) {
  const link = (a, b, km) => {
    if (!line.adjacency.has(a)) line.adjacency.set(a, []);
    line.adjacency.get(a).push({ to: b, km });
  };
  for (let i = 0; i + 1 < coords.length; i++) {
    const [a, b] = [coordKey(coords[i]), coordKey(coords[i + 1])];
    const km = distanceKm(toPosition(coords[i]), toPosition(coords[i + 1]));
    link(a, b, km);
    link(b, a, km);
  }
}

/** 駅から線路をたどり、最初にぶつかった別の駅を「隣の駅」とする（ダイクストラ法）。駅ID -> km */
function findNeighbors(line, startId) {
  const dist = new Map();
  const queue = [];
  for (const [key, id] of line.stationAt) {
    if (id !== startId) continue;
    dist.set(key, 0);
    queue.push({ key, km: 0 });
  }
  const neighbors = new Map();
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
