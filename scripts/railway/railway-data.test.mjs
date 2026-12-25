// できあがった路線データ（data/railway.json）が、ルールどおりに作られていて、実際の列車と合っているかを確かめる

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { summarizeRoute } from "../../lib/route.ts";
import { getReachableRoutes } from "../../lib/search.ts";
import { buildNetwork } from "./build-network.mjs";
import * as rules from "./rules.mjs";

const readData = (name) =>
  JSON.parse(fs.readFileSync(new URL(`../../data/${name}`, import.meta.url), "utf8"));
const railway = readData("railway.json");
const { lines, stations, edges, throughs, splits, walks } = railway;

const nameOf = (id) => stations[id].name;
const idOf = (name) => {
  const ids = Object.keys(stations).filter((id) => nameOf(id) === name);
  assert.equal(ids.length, 1, `${name} が 1 駅に決まらない`);
  return ids[0];
};

/** 一番早い経路の、乗り換え回数・時間と、路線の区間 */
function journey(from, to) {
  const route = getReachableRoutes(railway, idOf(from), 240)[idOf(to)];
  assert.ok(route, `${from} から ${to} へ行けない`);
  return { ...route, segments: summarizeRoute(idOf(from), route.steps) };
}

test("railway.json は、今のルールで作ったものと同じ（違うときは build-railway-data.mjs を実行する）", () => {
  const built = buildNetwork(readData("n02-network.json"), rules);
  assert.deepEqual({ lines, stations, edges, throughs, splits, walks }, built);
});

test("駅間は、データにある駅と路線だけを使い、所要時間が正の数になっている", () => {
  for (const { from, to, line, time, via = [] } of edges) {
    for (const id of [from, to, ...via]) assert.ok(stations[id], `駅 ${id} がない（${line}）`);
    assert.ok(lines[line], `路線 ${line} がない`);
    assert.ok(time > 0 && time < 60, `${line} ${nameOf(from)}〜${nameOf(to)}: ${time}分`);
    assert.notEqual(from, to);
  }
  for (const [name, { local }] of Object.entries(lines)) {
    if (local) assert.ok(lines[local], `${name} の各駅停車 ${local} がない`);
  }
});

test("すべての駅に読み仮名があり、駅名は標準の文字で書かれている", () => {
  const kana = readData("station-kana.json");
  assert.deepEqual(Object.keys(kana).sort(), Object.keys(stations).sort());
  for (const [id, { name }] of Object.entries(stations)) {
    assert.equal(name, name.normalize("NFKC"));
    assert.match(kana[id], /^[ぁ-ゖー・]+$/, name);
  }
});

test("ふもとへバスで行くケーブルカーを除いて、東京駅からすべての駅へ行ける", () => {
  const start = performance.now();
  const reached = getReachableRoutes(railway, idOf("東京"), Infinity);
  const elapsed = performance.now() - start;
  const missing = Object.keys(stations).filter((id) => !reached[id]);
  assert.deepEqual(missing.map(nameOf).sort(), ["滝本", "御岳山", "大山ケーブル", "大山寺", "阿夫利神社"].sort());
  assert.ok(elapsed < 1000, `計算に ${elapsed.toFixed(0)}ms かかった`);
});

test("枝分かれする駅には、列車がどちらへ行くかのルールがある", () => {
  const neighbors = {};
  for (const { from, to, line } of edges) {
    for (const [a, b] of [[from, to], [to, from]]) (neighbors[`${a}|${line}`] ??= new Set()).add(b);
  }
  const hasRule = new Set(splits.map(([station, line]) => `${station}|${line}`));
  const missing = Object.entries(neighbors)
    .filter(([key, set]) => set.size > 2 && !hasRule.has(key))
    .map(([key]) => key.split("|"))
    .map(([station, line]) => `${line} ${nameOf(station)}`);
  assert.deepEqual(missing, []);
});

test("直通運転のある区間は、乗り換えなしで行ける", () => {
  const pairs = `東京 熱海 / 渋谷 川越市 / 新宿 橋本 / 新宿 高尾山口 / 新宿 藤沢 / 押上 久喜 / 押上 中央林間
    飯田橋 東葉勝田台 / 西馬込 印旛日本医大 / 京急蒲田 青砥 / 西船橋 東京 / 西船橋 海浜幕張
    目黒 浦和美園 / 目黒 西高島平 / 日吉 海老名 / 二俣川 新宿 / 千葉 成東 / 鶴見 海芝浦`;
  for (const pair of pairs.split(/ \/ |\n/)) {
    const [from, to] = pair.trim().split(" ");
    assert.equal(journey(from, to).transfers, 0, `${from}〜${to}`);
  }
});

test("同じ路線でも、列車が分かれている駅では乗り換えになる", () => {
  const cases = [
    ["所沢", "吾野", "飯能"], // 西武池袋線
    ["湘南台", "片瀬江ノ島", "藤沢"], // 小田急江ノ島線
    ["森林公園", "寄居", "小川町"], // 東武東上線
    ["八王子", "倉賀野", "高麗川"], // JR八高線
    ["川崎", "浜川崎", "尻手"], // JR南武線（支線）
    ["幸手", "栗橋", "南栗橋"], // 東武日光線
    ["小田原", "強羅", "箱根湯本"], // 箱根登山電車
  ];
  for (const [from, to, station] of cases) {
    const { segments } = journey(from, to);
    const changes = segments.filter((s) => s.transfer).map((s) => nameOf(s.from));
    assert.deepEqual(changes, [station], `${from}〜${to}`);
  }
});

test("名前の違う近くの駅へは、歩いて乗り換える", () => {
  const { segments } = journey("大宮", "志木");
  const walk = segments.find((s) => s.line === null);
  assert.deepEqual([nameOf(walk.from), nameOf(walk.to)], ["北朝霞", "朝霞台"]);
});

test("運休中の区間の駅は入っていない", () => {
  const names = new Set(Object.values(stations).map((s) => s.name));
  for (const name of ["国吉", "大多喜", "上総亀山", "養老渓谷", "上総中野"]) {
    assert.ok(!names.has(name), name);
  }
});
