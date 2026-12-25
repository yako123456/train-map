// アプリが使う路線データ（data/railway.json）を作るスクリプト
//
// 使い方:
//   node scripts/build-railway-data.mjs
//     → data/n02-network.json に scripts/railway/rules.mjs のルールを当てはめて、data/railway.json を作る。
//       路線名・停車駅・直通運転・所要時間の速度などを直したときは、これだけでよい
//
//   node scripts/build-railway-data.mjs <N02 を展開したフォルダ>/UTF-8
//     → 国土数値情報の鉄道データ（N02-24_GML.zip など）から data/n02-network.json も作り直す。
//       年度の更新のときだけ使う。元データ: https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2024.html

import fs from "node:fs";
import path from "node:path";
import { buildNetwork } from "./railway/build-network.mjs";
import { extractNetwork } from "./railway/extract-n02.mjs";
import * as rules from "./railway/rules.mjs";

const dataPath = (name) => path.join(import.meta.dirname, "..", "data", name);
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

const n02Dir = process.argv[2];
if (n02Dir) {
  // ファイル名は「N02-年度（西暦の下 2 桁）_種類.geojson」
  const year = fs.readdirSync(n02Dir).join("\n").match(/^N02-(\d\d)_Station\.geojson$/m)?.[1];
  if (!year) throw new Error(`${n02Dir} に N02-XX_Station.geojson がありません`);
  const features = (type) => readJson(path.join(n02Dir, `N02-${year}_${type}.geojson`)).features;
  const network = extractNetwork(features("Station"), features("RailroadSection"));

  // 出典は画面にも表示する（CC BY 4.0 の条件）
  const source = `国土数値情報（鉄道データ）20${year}年版（国土交通省）を加工して作成`;
  // 差分を見やすくするため、駅・駅間を 1 行ずつ書き出す
  const stations = Object.entries(network.stations).map(
    ([id, s]) => `${JSON.stringify(id)}:${JSON.stringify(s)}`,
  );
  const edges = network.edges.map((e) => JSON.stringify(e));
  fs.writeFileSync(
    dataPath("n02-network.json"),
    `{\n"source":${JSON.stringify(source)},\n"license":"CC BY 4.0",\n` +
      `"stations":{\n${stations.join(",\n")}\n},\n"edges":[\n${edges.join(",\n")}\n]\n}\n`,
  );
  console.log(`data/n02-network.json: 駅 ${stations.length} / 駅間 ${edges.length}`);
}

const { source, license, ...n02 } = readJson(dataPath("n02-network.json"));
const network = buildNetwork(n02, rules);
fs.writeFileSync(dataPath("railway.json"), JSON.stringify({ source, license, ...network }));
console.log(
  `data/railway.json: 路線 ${Object.keys(network.lines).length} / 駅 ${Object.keys(network.stations).length}` +
    ` / 駅間 ${network.edges.length} / 直通 ${network.throughs.length} / 徒歩 ${network.walks.length}`,
);
