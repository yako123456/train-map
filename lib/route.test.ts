import { test } from "node:test";
import assert from "node:assert/strict";
import { countTransfers, summarizeRoute } from "./route.ts";
import { getReachableRoutes, TRANSFER_MINUTES, type Edge, type Through } from "./search.ts";

const edge = (from: string, to: string, line: string, time: number): Edge => ({ from, to, line, time });

test("出発駅の経路は空", () => {
  const routes = getReachableRoutes([edge("A", "B", "L", 1)], "A", 10);
  assert.deepEqual(routes.A, { time: 0, steps: [] });
  assert.deepEqual(summarizeRoute("A", routes.A.steps), []);
});

test("乗り換えありの経路を区間にまとめる", () => {
  const edges = [edge("A", "B", "L1", 2), edge("B", "C", "L1", 2), edge("C", "D", "L2", 2)];
  const r = getReachableRoutes(edges, "A", 100).D;
  assert.equal(r.time, 6 + TRANSFER_MINUTES);
  assert.deepEqual(r.steps.map((s) => s.station), ["B", "C", "D"]);
  assert.equal(countTransfers(r.steps), 1);
  assert.deepEqual(summarizeRoute("A", r.steps), [
    { line: "L1", from: "A", to: "C", stops: 2, through: false, stations: ["A", "B", "C"] },
    { line: "L2", from: "C", to: "D", stops: 1, through: false, stations: ["C", "D"] },
  ]);
});

test("直通運転は乗り換えに数えず、区間に印を付ける", () => {
  const edges = [edge("A", "B", "L1", 2), edge("B", "C", "L2", 2)];
  const throughs: Through[] = [["B", "L1", ["A"], "L2", ["C"]]];
  const r = getReachableRoutes(edges, "A", 100, throughs).C;
  assert.equal(r.time, 4);
  assert.equal(countTransfers(r.steps), 0);
  assert.deepEqual(summarizeRoute("A", r.steps), [
    { line: "L1", from: "A", to: "B", stops: 1, through: false, stations: ["A", "B"] },
    { line: "L2", from: "B", to: "C", stops: 1, through: true, stations: ["B", "C"] },
  ]);
});

test("最短の経路を選ぶ（遠回りでも乗り換えなしが速ければそちら）", () => {
  const edges = [
    edge("A", "B", "L1", 1),
    edge("B", "D", "L2", 1), // 乗り換えが必要: 1 + 5 + 1 = 7
    edge("A", "C", "L1", 2),
    edge("C", "D", "L1", 2), // 乗り換えなし: 4
  ];
  const r = getReachableRoutes(edges, "A", 100).D;
  assert.equal(r.time, 4);
  assert.deepEqual(r.steps.map((s) => s.station), ["C", "D"]);
});
