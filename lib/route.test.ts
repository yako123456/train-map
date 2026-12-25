import { test } from "node:test";
import assert from "node:assert/strict";
import { stationsAlong, summarizeRoute } from "./route.ts";
import { getReachableRoutes, type Edge, type Network } from "./search.ts";

const edge = (from: string, to: string, line: string, time: number): Edge => ({ from, to, line, time });

// 出発駅から行き先までの区間
const segments = (network: Network, start: string, goal: string) =>
  summarizeRoute(start, getReachableRoutes(network, start, 100)[goal].steps);

test("出発駅の経路は空になる", () => {
  assert.deepEqual(segments({ edges: [edge("A", "B", "L", 1)] }, "A", "A"), []);
});

test("同じ列車に乗り続ける駅間を、1 つの区間にまとめる", () => {
  const edges = [edge("A", "B", "L1", 2.1), edge("B", "C", "L1", 2.2), edge("C", "D", "L2", 3)];
  const common = { through: false };
  assert.deepEqual(segments({ edges }, "A", "D"), [
    { ...common, line: "L1", from: "A", to: "C", stations: ["A", "B", "C"], minutes: 4.3, transfer: false },
    { ...common, line: "L2", from: "C", to: "D", stations: ["C", "D"], minutes: 3, transfer: true },
  ]);
});

test("直通運転は、乗り換えとは別の印を付ける", () => {
  const network: Network = {
    edges: [edge("A", "B", "L1", 2), edge("B", "C", "L2", 2)],
    throughs: [["B", "L1", ["A"], "L2", ["C"]]],
  };
  const marks = segments(network, "A", "C").map(({ line, transfer, through }) => [line, transfer, through]);
  assert.deepEqual(marks, [["L1", false, false], ["L2", false, true]]);
});

test("同じ路線でも、乗り換える駅で区切る", () => {
  const network: Network = {
    edges: [edge("A", "B", "L", 2), edge("B", "D", "L", 2)],
    splits: [["B", "L", ["A"], ["D"]]],
  };
  const marks = segments(network, "A", "D").map(({ from, to, transfer }) => [from, to, transfer]);
  assert.deepEqual(marks, [["A", "B", false], ["B", "D", true]]);
});

test("歩く区間は路線名が null になり、前後の列車とは直通にならない", () => {
  const network: Network = {
    edges: [edge("A", "B", "L", 2), edge("C", "D", "L", 2)],
    walks: [["B", "C", 3]],
  };
  const marks = segments(network, "A", "D").map(({ line, transfer, through }) => [line, transfer, through]);
  assert.deepEqual(marks, [["L", false, false], [null, false, false], ["L", true, false]]);
});

test("地図に引く線は、急行が通過する駅も通る（逆向きに乗るときは、逆の順に通る）", () => {
  const edges: Edge[] = [
    { from: "A", to: "D", line: "L 急行", time: 5, via: ["B", "C"] },
    { from: "D", to: "E", line: "L 急行", time: 2 },
    { from: "A", to: "B", line: "L", time: 2 },
  ];
  const along = (start: string, goal: string) =>
    segments({ edges }, start, goal).map((s) => stationsAlong(s, edges));
  assert.deepEqual(along("A", "E"), [["A", "B", "C", "D", "E"]]);
  assert.deepEqual(along("E", "A"), [["E", "D", "C", "B", "A"]]);
});
