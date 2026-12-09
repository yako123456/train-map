// data/railway.json の各駅に読み仮名（ひらがな）を付けて data/station-kana.json を作るスクリプト
//
// 使い方:
//   node scripts/build-station-kana.mjs
//   → Wikidata から首都圏の駅の読み仮名（P1814「仮名表記」）を取得し、
//     駅名と座標の近さで data/railway.json の駅と突き合わせる
//   Wikidata に読みがない駅は、下の MANUAL_KANA で補う
//
// 出典: Wikidata（CC0）

import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const RAILWAY = path.join(ROOT, "data/railway.json");
const OUTPUT = path.join(ROOT, "data/station-kana.json");

// 同じ名前の駅を取り違えないよう、この距離（km）より遠い Wikidata の駅は使わない
const MAX_DISTANCE_KM = 15;

// Wikidata に読み仮名が登録されていない駅（駅名 → よみ）
const MANUAL_KANA = {
  十国峠山麓: "じっこくとうげさんろく",
  十国峠山頂: "じっこくとうげさんちょう",
  京成幕張本郷: "けいせいまくはりほんごう",
  御岳山: "みたけさん",
  滝本: "たきもと",
  内宿: "うちじゅく",
  原市: "はらいち",
  加茂宮: "かものみや",
  沼南: "しょうなん",
  今羽: "こんば",
  吉野原: "よしのはら",
  丸山: "まるやま",
  伊奈中央: "いなちゅうおう",
  鉄道博物館: "てつどうはくぶつかん",
  東宮原: "ひがしみやはら",
  羽貫: "はぬき",
  志久: "しく",
  練馬: "ねりま",
  鰭ヶ崎: "ひれがさき",
  流山: "ながれやま",
  小金城趾: "こがねじょうし",
  平和台: "へいわだい",
  大山寺: "おおやまでら",
  大山ケーブル: "おおやまけーぶる",
  阿夫利神社: "あふりじんじゃ",
  宮脇: "みやわき",
  筑波山頂: "つくばさんちょう",
  モノレール浜松町: "ものれーるはままつちょう",
  東尾久三丁目: "ひがしおぐさんちょうめ",
  町屋駅前: "まちやえきまえ",
  向原: "むこうはら",
  飛鳥山: "あすかやま",
  大塚駅前: "おおつかえきまえ",
  巣鴨新田: "すがもしんでん",
  倉賀野: "くらがの",
  玉戸: "たまど",
  川角: "かわかど",
  "ベイサイド･ステーション": "べいさいどすてーしょん",
};

// 一都三県をおおまかに囲む範囲（build-railway-data.mjs と同じ）
const QUERY = `
SELECT ?name ?kana ?coord WHERE {
  SERVICE wikibase:box {
    ?item wdt:P625 ?coord .
    bd:serviceParam wikibase:cornerSouthWest "Point(138.9 34.9)"^^geo:wktLiteral .
    bd:serviceParam wikibase:cornerNorthEast "Point(140.9 36.3)"^^geo:wktLiteral .
  }
  ?item wdt:P1814 ?kana .
  ?item wdt:P31/wdt:P279* wd:Q55488 .
  ?item rdfs:label ?name . FILTER(LANG(?name) = "ja")
}`;

const toHiragana = (s) =>
  s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

// 「赤坂駅 (東京都)」「市ケ谷駅」などの表記ゆれをそろえる
const normalizeName = (s) =>
  s
    .normalize("NFKC")
    .replace(/[ヶヵ]/g, "ケ")
    .replace(/･/g, "・")
    .replace(/\s*[（(].*?[）)]\s*/g, "")
    .replace(/(駅|停留場|停留所)$/, "")
    .trim();

const normalizeKana = (s) =>
  toHiragana(s.normalize("NFKC"))
    .replace(/[（(].*?[）)]/g, "")
    .replace(/[\s・]/g, "")
    .replace(/(えき|ていりゅうじょう|ていりゅうしょ)$/, "");

function distanceKm([lat1, lon1], [lat2, lon2]) {
  const dx = (lon1 - lon2) * 111 * Math.cos((lat1 * Math.PI) / 180);
  const dy = (lat1 - lat2) * 111;
  return Math.hypot(dx, dy);
}

const res = await fetch(
  `https://query.wikidata.org/sparql?query=${encodeURIComponent(QUERY)}`,
  {
    headers: {
      Accept: "application/sparql-results+json",
      "User-Agent": "train-map-build/0.1",
    },
  },
);
if (!res.ok) throw new Error(`Wikidata の取得に失敗しました: ${res.status}`);
const rows = (await res.json()).results.bindings;

const byName = new Map();
for (const r of rows) {
  const m = r.coord.value.match(/Point\(([-\d.]+) ([-\d.]+)\)/);
  if (!m) continue;
  const name = normalizeName(r.name.value);
  if (!byName.has(name)) byName.set(name, []);
  byName.get(name).push({ kana: normalizeKana(r.kana.value), position: [+m[2], +m[1]] });
}

const { stations } = JSON.parse(fs.readFileSync(RAILWAY, "utf8"));
const result = {};
const missing = [];
for (const [id, s] of Object.entries(stations)) {
  const nearest = (byName.get(normalizeName(s.name)) ?? [])
    .map((c) => ({ ...c, d: distanceKm(s.position, c.position) }))
    .filter((c) => c.d < MAX_DISTANCE_KM)
    .sort((a, b) => a.d - b.d)[0];
  const kana = nearest?.kana ?? MANUAL_KANA[s.name];
  if (kana) result[id] = kana;
  else missing.push(s.name);
}

fs.writeFileSync(OUTPUT, JSON.stringify(result, null, 0) + "\n");
console.log(`読み仮名: ${Object.keys(result).length} / ${Object.keys(stations).length} 駅`);
if (missing.length > 0) console.log(`読みが見つからない駅: ${missing.join("、")}`);
