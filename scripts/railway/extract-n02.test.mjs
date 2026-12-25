import { test } from "node:test";
import assert from "node:assert/strict";
import { extractNetwork } from "./extract-n02.mjs";

// N02 の GeoJSON と同じ形の、小さなデータを作る。座標は [経度, 緯度]
const LAT = 35.7;
const at = (lon, lat = LAT) => [lon, lat];
const feature = (operator, line, coordinates, properties = {}) => ({
  properties: { N02_003: line, N02_004: operator, ...properties },
  geometry: { type: "LineString", coordinates },
});
const station = (operator, line, name, group, coordinates) =>
  feature(operator, line, coordinates, { N02_005: name, N02_005g: group });

const nameOf = ({ stations }, id) => stations[id].name;
const links = (network) =>
  network.edges.map((e) => `${e.line}:${[nameOf(network, e.from), nameOf(network, e.to)].sort().join("-")}`).sort();

test("線路でつながる隣の駅どうしを、ホームの端から端までの距離でつなぐ", () => {
  // 東西に延びる路線。駅のホームは経度 0.002 度ぶん（約 180m）
  const network = extractNetwork(
    [
      station("A鉄道", "本線", "一番町", "1", [at(139.7), at(139.702)]),
      station("A鉄道", "本線", "二番町", "2", [at(139.72), at(139.722)]),
      station("A鉄道", "本線", "三番町", "3", [at(139.74), at(139.742)]),
    ],
    [
      feature("A鉄道", "本線", [at(139.702), at(139.71), at(139.72)]),
      feature("A鉄道", "本線", [at(139.722), at(139.74)]),
    ],
  );
  assert.deepEqual(links(network), ["A鉄道 本線:一番町-二番町", "A鉄道 本線:三番町-二番町"]);
  // 経度 0.018 度 × cos(35.7°) ≒ 1.63km
  assert.deepEqual(network.edges.map((e) => e.km), [1.63, 1.63]);
  assert.deepEqual(network.stations["1"], { name: "一番町", position: [LAT, 139.701] });
});

test("同じ名前の駅は、近ければ 1 つにまとめ、離れていれば別の駅にする", () => {
  const { stations, edges } = extractNetwork(
    [
      station("A鉄道", "本線", "中央", "1", [at(139.7), at(139.702)]),
      station("B地下鉄", "1号線", "中央", "2", [at(139.705), at(139.707)]), // 約 450m
      station("B地下鉄", "1号線", "東町", "3", [at(139.72), at(139.722)]),
      station("C鉄道", "山線", "中央", "4", [at(139.2), at(139.202)]), // 約 45km
    ],
    [feature("B地下鉄", "1号線", [at(139.707), at(139.72)])],
  );
  assert.deepEqual(Object.keys(stations), ["1", "3", "4"]);
  assert.equal(stations["4"].name, "中央");
  assert.deepEqual([edges[0].from, edges[0].to].sort(), ["1", "3"]); // まとめた後の駅ID でつながる
});

test("新幹線と、首都圏の外の路線は入れない", () => {
  const { stations, edges } = extractNetwork(
    [
      station("JR", "東北新幹線", "東京", "1", [at(139.76), at(139.762)]),
      station("JR", "大阪環状線", "大阪", "2", [at(135.49, 34.7), at(135.492, 34.7)]),
    ],
    [feature("JR", "東北新幹線", [at(139.762), at(139.8)])],
  );
  assert.deepEqual({ stations, edges }, { stations: {}, edges: [] });
});

test("駅名の文字を標準のものにそろえる（見た目が同じで文字コードが違う漢字など）", () => {
  const { stations } = extractNetwork(
    [
      station("京王電鉄", "京王線", "笹\uFA10", "1", [at(139.66), at(139.662)]),
      station("舞浜リゾートライン", "本線", "ベイサイド･ステーション", "2", [at(139.88), at(139.882)]),
    ],
    [],
  );
  assert.deepEqual(Object.values(stations).map((s) => s.name), ["笹塚", "ベイサイド・ステーション"]);
});
