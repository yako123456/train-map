import { test } from "node:test";
import assert from "node:assert/strict";
import {
  findStationIds,
  linesByStation,
  normalizeStationName,
  stationLabel,
  suggestStationIds,
  toHiragana,
  type Station,
} from "./stations.ts";

const stations: Record<string, Station> = {
  "1": { name: "東京", position: [35.68, 139.76], kind: "both" },
  "2": { name: "赤坂", position: [35.67, 139.73], kind: "other" },
  "3": { name: "赤坂", position: [35.56, 138.91], kind: "other" },
};

test("駅名の前後の空白と末尾の「駅」を取り除く", () => {
  assert.equal(normalizeStationName("  東京駅 "), "東京");
  assert.equal(normalizeStationName("東京"), "東京");
  assert.equal(normalizeStationName("駅"), "");
});

test("一致する駅IDを返す", () => {
  assert.deepEqual(findStationIds(stations, "東京駅"), ["1"]);
});

test("同じ名前の駅はすべて返す", () => {
  assert.deepEqual(findStationIds(stations, "赤坂").sort(), ["2", "3"]);
});

test("空欄・一致しない入力は空配列", () => {
  assert.deepEqual(findStationIds(stations, ""), []);
  assert.deepEqual(findStationIds(stations, "   "), []);
  assert.deepEqual(findStationIds(stations, "存在しない駅"), []);
  assert.deepEqual(findStationIds(stations, "<img src=x onerror=alert(1)>"), []);
});

test("駅ごとの路線一覧を重複なしで作る", () => {
  const lines = linesByStation([
    { from: "2", to: "4", line: "東京地下鉄 9号線千代田線", time: 1 },
    { from: "2", to: "5", line: "東京地下鉄 9号線千代田線", time: 1 },
    { from: "3", to: "6", line: "富士山麓電気鉄道 大月線", time: 1 },
  ]);
  assert.deepEqual(lines["2"], ["東京地下鉄 9号線千代田線"]);
  assert.deepEqual(lines["3"], ["富士山麓電気鉄道 大月線"]);
});

test("同名駅を見分ける表示名を作る", () => {
  assert.equal(stationLabel("赤坂", ["東京地下鉄 9号線千代田線"]), "赤坂（東京地下鉄 9号線千代田線）");
  assert.equal(stationLabel("霞ヶ関", ["A", "B", "C"]), "霞ヶ関（A・B ほか1路線）");
  assert.equal(stationLabel("東京"), "東京");
});

test("入力途中の文字から候補を返す（完全一致・前方一致・部分一致の順）", () => {
  const s: Record<string, Station> = {
    "1": { name: "新宿三丁目", position: [0, 0], kind: "other" },
    "2": { name: "西新宿", position: [0, 0], kind: "other" },
    "3": { name: "新宿", position: [0, 0], kind: "both" },
    "4": { name: "新橋", position: [0, 0], kind: "both" },
    "5": { name: "東京", position: [0, 0], kind: "both" },
  };
  assert.deepEqual(suggestStationIds(s, "新宿"), ["3", "1", "2"]);
  // 「新」: 前方一致（新宿・新橋・新宿三丁目）→ 部分一致（西新宿）
  const shin = suggestStationIds(s, "新");
  assert.deepEqual(shin.slice(0, 2).sort(), ["3", "4"]);
  assert.deepEqual(shin.slice(2), ["1", "2"]);
  assert.deepEqual(suggestStationIds(s, "新宿駅"), ["3", "1", "2"]);
  assert.equal(suggestStationIds(s, "新", {}, 2).length, 2);
});

test("空欄・一致しない入力では候補なし", () => {
  assert.deepEqual(suggestStationIds(stations, ""), []);
  assert.deepEqual(suggestStationIds(stations, "  "), []);
  assert.deepEqual(suggestStationIds(stations, "存在しない"), []);
});

test("読み仮名（ひらがな・カタカナ）でも候補を返す", () => {
  const s: Record<string, Station> = {
    "1": { name: "新宿", position: [0, 0], kind: "both" },
    "2": { name: "新宿三丁目", position: [0, 0], kind: "other" },
    "3": { name: "日暮里", position: [0, 0], kind: "both" },
    "4": { name: "西日暮里", position: [0, 0], kind: "both" },
  };
  const kana = { "1": "しんじゅく", "2": "しんじゅくさんちょうめ", "3": "にっぽり", "4": "にしにっぽり" };
  assert.deepEqual(suggestStationIds(s, "しんじゅく", kana), ["1", "2"]);
  assert.deepEqual(suggestStationIds(s, "シンジュク", kana), ["1", "2"]);
  assert.deepEqual(suggestStationIds(s, "にっぽりえき", kana), ["3", "4"]);
  assert.deepEqual(suggestStationIds(s, "ﾆｯﾎﾟﾘ", kana), ["3", "4"]);
  assert.deepEqual(suggestStationIds(s, "しんじゅく", {}), []);
});

test("カタカナをひらがなにそろえる", () => {
  assert.equal(toHiragana("シンジュク"), "しんじゅく");
  assert.equal(toHiragana("ﾓﾉﾚｰﾙ"), "ものれーる");
  assert.equal(toHiragana("東京"), "東京");
});
