import { test } from "node:test";
import assert from "node:assert/strict";
import {
  findStationIds,
  linesByStation,
  normalizeStationName,
  stationLabel,
  suggestStationIds,
  toReading,
  type Station,
} from "./stations.ts";

// 駅ID → 駅名 から、テスト用の駅データを作る
const stationsOf = (names: Record<string, string>): Record<string, Station> =>
  Object.fromEntries(
    Object.entries(names).map(([id, name]) => [id, { name, position: [0, 0], kind: "other" }]),
  );

test("駅名の前後の空白と、末尾の「駅」を取り除く", () => {
  assert.equal(normalizeStationName("  東京駅 "), "東京");
  assert.equal(normalizeStationName("東京"), "東京");
  assert.equal(normalizeStationName("駅"), "");
});

test("よくある表記の違いがあっても、同じ駅名とみなす", () => {
  const same = [
    ["霞ヶ関", "霞ケ関", "霞が関"],
    ["四ツ谷", "四ッ谷"],
    ["御茶ノ水", "御茶の水", "お茶の水", "お茶ノ水"],
    ["センター北", "ｾﾝﾀｰ北"],
    ["笹塚", "笹\uFA10"], // 見た目は同じで、文字コードが違う「塚」
  ];
  for (const [first, ...others] of same) {
    for (const other of others) {
      assert.equal(normalizeStationName(other), normalizeStationName(first), other);
    }
  }
  assert.notEqual(normalizeStationName("新宿"), normalizeStationName("新宿三丁目"));
});

test("入力した駅名に一致する駅をすべて返す", () => {
  const stations = stationsOf({ "1": "東京", "2": "赤坂", "3": "赤坂", "4": "市ヶ谷" });
  assert.deepEqual(findStationIds(stations, "東京駅"), ["1"]);
  assert.deepEqual(findStationIds(stations, "赤坂"), ["2", "3"]); // 同じ名前の別の駅
  assert.deepEqual(findStationIds(stations, "市ケ谷"), ["4"]);
  for (const input of ["", "   ", "駅", "存在しない駅", "東", "<img src=x onerror=alert(1)>"]) {
    assert.deepEqual(findStationIds(stations, input), [], input);
  }
});

test("駅名が一致しなければ、読み仮名が一致する駅を返す", () => {
  const stations = stationsOf({ "1": "大崎", "2": "尾崎", "3": "おおさき" });
  const kana = { "1": "おおさき", "2": "おざき", "3": "おおさき" };
  assert.deepEqual(findStationIds(stations, "おざき", kana), ["2"]);
  assert.deepEqual(findStationIds(stations, "オザキえき", kana), ["2"]);
  assert.deepEqual(findStationIds(stations, "おおさき", kana), ["3"]); // 駅名の一致を優先する
  assert.deepEqual(findStationIds(stations, "おざ", kana), []);
  assert.deepEqual(findStationIds(stations, "えき", { "1": "おおさき" }), []);
});

test("駅ごとの路線名を、重複なしで返す（急行などは、各駅停車の路線名にまとめる）", () => {
  const edges = [
    { from: "1", to: "2", line: "東急東横線", time: 1 },
    { from: "2", to: "3", line: "東急東横線", time: 1 },
    { from: "1", to: "3", line: "東急東横線 特急", time: 1 },
    { from: "2", to: "4", line: "JR横浜線", time: 1 },
  ];
  const lines = linesByStation(edges, {
    東急東横線: { kind: "other" },
    "東急東横線 特急": { kind: "other", local: "東急東横線" },
    JR横浜線: { kind: "jr" },
  });
  assert.deepEqual(lines["1"], ["東急東横線"]);
  assert.deepEqual(lines["2"], ["JR横浜線", "東急東横線"]);
});

test("同じ名前の駅を見分ける表示名を作る", () => {
  assert.equal(stationLabel("赤坂", ["東京メトロ千代田線"]), "赤坂（東京メトロ千代田線）");
  assert.equal(stationLabel("霞ヶ関", ["A", "B", "C"]), "霞ヶ関（A・B ほか1路線）");
  assert.equal(stationLabel("東京"), "東京");
});

test("入力途中の文字から、完全一致・前方一致・部分一致の順に候補を返す", () => {
  const stations = stationsOf({
    "1": "新宿三丁目",
    "2": "西新宿",
    "3": "新宿",
    "4": "新橋",
    "5": "東京",
  });
  assert.deepEqual(suggestStationIds(stations, "新宿"), ["3", "1", "2"]);
  assert.deepEqual(suggestStationIds(stations, "新宿駅"), ["3", "1", "2"]);
  // 「新」: 前方一致（名前が短い順）→ 部分一致
  const suggestions = suggestStationIds(stations, "新");
  assert.deepEqual(suggestions.slice(0, 2).sort(), ["3", "4"]);
  assert.deepEqual(suggestions.slice(2), ["1", "2"]);
  assert.equal(suggestStationIds(stations, "新", {}, 2).length, 2);
  for (const input of ["", "  ", "存在しない"]) {
    assert.deepEqual(suggestStationIds(stations, input), [], input);
  }
});

test("読み仮名（ひらがな・カタカナ・半角カナ）でも候補を返す", () => {
  const stations = stationsOf({ "1": "新宿", "2": "新宿三丁目", "3": "日暮里", "4": "西日暮里" });
  const kana = {
    "1": "しんじゅく",
    "2": "しんじゅくさんちょうめ",
    "3": "にっぽり",
    "4": "にしにっぽり",
  };
  assert.deepEqual(suggestStationIds(stations, "しんじゅく", kana), ["1", "2"]);
  assert.deepEqual(suggestStationIds(stations, "シンジュク", kana), ["1", "2"]);
  assert.deepEqual(suggestStationIds(stations, "にっぽりえき", kana), ["3", "4"]);
  assert.deepEqual(suggestStationIds(stations, "ﾆｯﾎﾟﾘ", kana), ["3", "4"]);
  assert.deepEqual(suggestStationIds(stations, "しんじゅく"), []);
});

test("読み仮名を、ひらがなにそろえる", () => {
  assert.equal(toReading(" シンジュク "), "しんじゅく");
  assert.equal(toReading("ﾓﾉﾚｰﾙ"), "ものれーる");
  assert.equal(toReading("しながわえき"), "しながわ");
});
