import { test } from "node:test";
import assert from "node:assert/strict";
import { buildNetwork } from "./build-network.mjs";

// 駅名をそのまま駅ID にした、小さなデータを作る。駅は約 2km おきに東西に並べる
const stationsOf = (names) =>
  Object.fromEntries(
    names.split(" ").map((name, i) => [name, { name, position: [35.7, 139 + i * 0.022] }]),
  );
// "A B C" → A-B と B-C の駅間（どれも 2km）
const track = (line, names) => {
  const list = names.split(" ");
  return list.slice(1).map((to, i) => ({ from: list[i], to, line, km: 2 }));
};
const rail = (name, options) => ({ name, kind: "other", speed: 60, ...options });

const build = (n02, rules) =>
  buildNetwork(n02, {
    BASE_MINUTES: 1,
    PLATFORM_KM: 0.5,
    TRACK_ONLY: null,
    EXCLUDED_LINES: [],
    TRACK_FIXES: {},
    SUSPENDED: [],
    SERVICES: [],
    WALKS: { maxKm: 0.5, detour: 1.3, kmPerMinute: 0.08, add: [], remove: [] },
    THROUGH_SERVICES: [],
    SPLIT_SERVICES: [],
    ...rules,
  });

const abcd = { stations: stationsOf("A B C D"), edges: track("x鉄道 本線", "A B C D") };
const links = ({ edges }) => edges.map((e) => `${e.line}:${e.from}-${e.to}=${e.time}`);

test("路線名を言い換え、距離と速度から所要時間を求める", () => {
  const network = build(abcd, { LINES: { "x鉄道 本線": rail("x線") } });
  // 停車のぶん 1 分 + 2km ÷ 60km/h = 3 分
  assert.deepEqual(links(network), ["x線:A-B=3", "x線:B-C=3", "x線:C-D=3"]);
  assert.deepEqual(network.lines, { x線: { kind: "other" } });
});

test("一部の区間だけ、路線名や速度を変えられる", () => {
  const parts = [
    { stations: ["A", "C"], speed: 30 },
    { stations: ["C", "D"], name: "x新線" },
  ];
  const network = build(abcd, { LINES: { "x鉄道 本線": rail("x線", { parts }) } });
  assert.deepEqual(links(network), ["x線:A-B=5", "x線:B-C=5", "x新線:C-D=3"]);
});

test("運行系統の停車駅をつなぐ。通過する駅は via に入れ、ホームの長さも距離に足す", () => {
  const service = { track: "x鉄道", kind: "other", speed: 60 };
  const network = build(abcd, {
    LINES: { "x鉄道 本線": null },
    SERVICES: [
      { ...service, name: "x線", stations: ["A", "B", "C", "D"] },
      { ...service, name: "x線 急行", local: "x線", skips: true, stations: ["A", "D"] },
    ],
  });
  const express = network.edges.find((e) => e.line === "x線 急行");
  // 1 分 + (2 + 0.5 + 2 + 0.5 + 2)km ÷ 60km/h = 8 分
  assert.deepEqual(express, { from: "A", to: "D", line: "x線 急行", time: 8, via: ["B", "C"] });
  assert.deepEqual(network.lines["x線 急行"], { kind: "other", local: "x線" });
});

test("環状線は最後の駅から最初の駅へ戻り、km で指定した駅間はその距離を使う", () => {
  const n02 = { ...abcd, edges: [...abcd.edges, { from: "D", to: "A", line: "x鉄道 本線", km: 4 }] };
  const network = build(n02, {
    LINES: { "x鉄道 本線": null },
    SERVICES: [
      { name: "x線", track: "x鉄道", kind: "jr", speed: 60, loop: true, stations: ["A", "B", "C", "D"], km: { "B-C": 9 } },
    ],
  });
  assert.deepEqual(links(network), ["x線:A-B=3", "x線:B-C=10", "x線:C-D=3", "x線:D-A=5"]);
});

test("線路のつながりを直す（駅間を足す・除く・途中に駅を入れる）", () => {
  const n02 = {
    stations: stationsOf("A B 新駅 C D"),
    edges: [
      { from: "A", to: "B", line: "x鉄道 本線", km: 2 },
      { from: "B", to: "C", line: "x鉄道 本線", km: 2.5 },
      { from: "A", to: "C", line: "x鉄道 本線", km: 4.5 },
    ],
  };
  const network = build(n02, {
    LINES: { "x鉄道 本線": rail("x線") },
    TRACK_FIXES: {
      "x鉄道 本線": { remove: [["A", "C"]], insert: [["B", "新駅", "C"]], add: [["C", "D", 5]] },
    },
  });
  // B-C の 2.5km から新駅のホーム 0.5km を引き、残りを直線距離の比（ここでは半分ずつ）で分ける
  assert.deepEqual(links(network), ["x線:A-B=3", "x線:B-新駅=2", "x線:新駅-C=2", "x線:C-D=6"]);
});

test("運休区間を除き、列車が来なくなった駅も除く", () => {
  const LINES = { "x鉄道 本線": rail("x線") };
  const partial = build(abcd, { LINES, SUSPENDED: [{ line: "x鉄道 本線", between: ["B", "D"] }] });
  assert.deepEqual(links(partial), ["x線:A-B=3"]);
  assert.deepEqual(Object.keys(partial.stations), ["A", "B"]);
  assert.deepEqual(build(abcd, { LINES, SUSPENDED: [{ line: "x鉄道 本線" }] }).edges, []);
});

test("駅に、通る路線の種類（JR・JR以外・両方）を付ける", () => {
  const n02 = { stations: abcd.stations, edges: [...track("JR j線", "A B"), ...track("x鉄道 本線", "B C")] };
  const { stations } = build(n02, {
    LINES: { "JR j線": { name: "JR j線", kind: "jr", speed: 60 }, "x鉄道 本線": rail("x線") },
  });
  assert.deepEqual(Object.values(stations).map((s) => s.kind), ["jr", "both", "other"]);
});

test("近くにある駅どうしを徒歩でつなぐ（同じ路線の駅どうしは除く）", () => {
  // P と Q は A から約 330m。P は A と同じ路線、Q は別の路線の駅
  const n02 = {
    stations: {
      ...stationsOf("A B C D"),
      P: { name: "P", position: [35.703, 139] },
      Q: { name: "Q", position: [35.697, 139] },
    },
    edges: [...track("x鉄道 本線", "P A B"), ...track("y鉄道 本線", "Q C"), ...track("y鉄道 本線", "C D")],
  };
  const LINES = { "x鉄道 本線": rail("x線"), "y鉄道 本線": rail("y線") };
  const WALKS = { maxKm: 0.5, detour: 1.3, kmPerMinute: 0.08, add: [], remove: [] };
  // 約 0.33km × 1.3 ÷ 分速 0.08km ≒ 5 分
  assert.deepEqual(build(n02, { LINES }).walks, [["A", "Q", 5]]);
  assert.deepEqual(build(n02, { LINES, WALKS: { ...WALKS, remove: [["A", "Q"]] } }).walks, []);
  const added = build(n02, { LINES, WALKS: { ...WALKS, add: [["B", "C"]] } }).walks;
  assert.deepEqual(added.map(([a, b]) => `${a}-${b}`), ["A-Q", "B-C"]);
});

test("直通運転と枝分かれのルールを、駅名から駅ID に直す", () => {
  const n02 = {
    stations: stationsOf("A B C D"),
    edges: [...track("x鉄道 本線", "A B C"), ...track("y鉄道 本線", "B D")],
  };
  const network = build(n02, {
    LINES: { "x鉄道 本線": rail("x線"), "y鉄道 本線": rail("y線") },
    THROUGH_SERVICES: [["B", "x線", ["A"], "y線", ["D"]]],
    SPLIT_SERVICES: [["B", "x線", ["A"], ["C"]]],
  });
  assert.deepEqual(network.throughs, [["B", "x線", ["A"], "y線", ["D"]]]);
  assert.deepEqual(network.splits, [["B", "x線", ["A"], ["C"]]]);
});

test("同じ名前の駅が複数あるときは、並びの前の駅に近いほうを選ぶ", () => {
  const n02 = {
    stations: {
      ...stationsOf("A B"),
      near: { name: "中央", position: [35.7, 139.05] },
      far: { name: "中央", position: [36.2, 140.5] },
    },
    edges: [
      { from: "A", to: "B", line: "x鉄道 本線", km: 2 },
      { from: "B", to: "near", line: "x鉄道 本線", km: 2 },
      { from: "far", to: "A", line: "y鉄道 本線", km: 90 },
    ],
  };
  const network = build(n02, {
    LINES: { "x鉄道 本線": null, "y鉄道 本線": rail("y線") },
    SERVICES: [{ name: "x線", track: "x鉄道", kind: "other", speed: 60, stations: ["A", "B", "中央"] }],
  });
  assert.ok(links(network).includes("x線:B-near=3"));
});

test("ルールとデータが食い違うときは、黙って進めずに例外を投げる", () => {
  const LINES = { "x鉄道 本線": rail("x線") };
  const trackOnly = { "x鉄道 本線": null };
  const service = { name: "x線", track: "x鉄道", kind: "other", speed: 60 };
  const cases = [
    [{ LINES: {} }, /LINES にない路線/],
    [{ LINES: { ...LINES, "z鉄道 本線": rail("z線") } }, /データにない路線がルールにあります/],
    [{ LINES: trackOnly, SERVICES: [{ ...service, stations: ["A", "C", "D"] }] }, /間に駅があります: B/],
    [{ LINES: trackOnly, SERVICES: [{ ...service, stations: ["A", "B", "C"] }] }, /どの運行系統にも入っていません: D/],
    [{ LINES: trackOnly, SERVICES: [{ ...service, stations: ["A", "まちがい"] }] }, /駅がデータにありません: まちがい/],
    [{ LINES, TRACK_FIXES: { "x鉄道 本線": { add: [["A", "B", 1]] } } }, /もうデータにあります/],
    [{ LINES, TRACK_FIXES: { "x鉄道 本線": { remove: [["A", "C"]] } } }, /駅間 A〜C がありません/],
    [{ LINES, THROUGH_SERVICES: [["B", "x線", ["D"], "x線", ["A"]]] }, /B の隣に D がありません/],
    [{ LINES, WALKS: { maxKm: 0.5, detour: 1, kmPerMinute: 0.08, add: [], remove: [["A", "D"]] } }, /remove は不要です/],
  ];
  for (const [rules, message] of cases) assert.throws(() => build(abcd, rules), message);
});
