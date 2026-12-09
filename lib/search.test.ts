import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { getReachableStations, TRANSFER_MINUTES, type Edge, type Through } from "./search.ts";

const edge = (from: string, to: string, line: string, time: number): Edge => ({ from, to, line, time });

test("駅間データが空なら出発駅だけを返す", () => {
  assert.deepEqual(getReachableStations([], "A", 10), { A: 0 });
});

test("データに無い出発駅でも例外にならず、出発駅だけを返す", () => {
  assert.deepEqual(getReachableStations([edge("A", "B", "L", 1)], "Z", 10), { Z: 0 });
});

test("制限時間を超える駅は含めない（駅間は双方向）", () => {
  const result = getReachableStations([edge("A", "B", "L", 3), edge("B", "C", "L", 3)], "C", 5);
  assert.deepEqual(result, { C: 0, B: 3 });
});

test("制限時間ちょうどの駅は含める", () => {
  const result = getReachableStations([edge("A", "B", "L", 5)], "A", 5);
  assert.equal(result.B, 5);
});

test("路線が変わると乗り換え時間を足す", () => {
  const result = getReachableStations([edge("A", "B", "L1", 2), edge("B", "C", "L2", 2)], "A", 100);
  assert.equal(result.C, 4 + TRANSFER_MINUTES);
});

test("最短の経路の時間を返す", () => {
  const edges = [edge("A", "B", "L", 10), edge("A", "C", "L", 1), edge("C", "B", "L", 1)];
  assert.equal(getReachableStations(edges, "A", 100).B, 2);
});

test("直通運転は決められた向きだけ乗り換え時間を足さない", () => {
  const edges = [edge("A", "B", "L1", 2), edge("B", "C", "L2", 2), edge("B", "D", "L2", 2)];
  const throughs: Through[] = [["B", "L1", ["A"], "L2", ["C"]]];
  const result = getReachableStations(edges, "A", 100, throughs);
  assert.equal(result.C, 4); // 直通（A→B→C）
  // B→D は直通の向きではないので乗り換え。直通で C まで行ってから折り返しても、折り返しは乗り換え扱い
  assert.equal(result.D, 4 + TRANSFER_MINUTES);
});

test("直通運転は逆向きにも適用される", () => {
  const edges = [edge("A", "B", "L1", 2), edge("B", "C", "L2", 2)];
  const throughs: Through[] = [["B", "L1", ["A"], "L2", ["C"]]];
  assert.equal(getReachableStations(edges, "C", 100, throughs).A, 4);
});

test("実データ: 東京駅から10分で神田・有楽町に行け、全駅がデータに存在する", () => {
  const data = JSON.parse(
    fs.readFileSync(new URL("../data/railway.json", import.meta.url), "utf8")
  ) as { stations: Record<string, { name: string }>; edges: Edge[]; throughs: Through[] };
  const tokyo = Object.keys(data.stations).find((id) => data.stations[id].name === "東京");
  assert.ok(tokyo, "東京駅がデータにない");

  const near = getReachableStations(data.edges, tokyo, 10, data.throughs);
  const names = Object.keys(near).map((id) => data.stations[id].name);
  assert.ok(names.includes("神田"), names.join(","));
  assert.ok(names.includes("有楽町"), names.join(","));

  const start = performance.now();
  const far = getReachableStations(data.edges, tokyo, 180, data.throughs);
  const elapsed = performance.now() - start;
  for (const [id, time] of Object.entries(far)) {
    assert.ok(data.stations[id], `駅 ${id} がデータにない`);
    assert.ok(time >= 0 && time <= 180, `${id} の時間 ${time} が範囲外`);
  }
  assert.ok(elapsed < 2000, `計算に ${elapsed.toFixed(0)}ms かかった`);
});

test("乗り換え時間を指定できる", () => {
  const edges = [edge("A", "B", "L1", 2), edge("B", "C", "L2", 2)];
  assert.equal(getReachableStations(edges, "A", 100, [], 3).C, 4 + 3);
  assert.equal(getReachableStations(edges, "A", 100, [], 10).C, 4 + 10);
});
