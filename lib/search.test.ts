import { test } from "node:test";
import assert from "node:assert/strict";
import { getReachableRoutes, TRANSFER_MINUTES, type Edge, type Network } from "./search.ts";

const edge = (from: string, to: string, line: string, time: number): Edge => ({ from, to, line, time });

// 駅ごとの所要時間だけを見る
function times(network: Network, start: string, maxTime = 100, transferMinutes?: number) {
  const routes = getReachableRoutes(network, start, maxTime, transferMinutes);
  return Object.fromEntries(Object.entries(routes).map(([id, r]) => [id, r.time]));
}

test("行ける駅がなければ、出発駅だけを返す（データに無い駅から探しても同じ）", () => {
  const start = { time: 0, transfers: 0, steps: [] };
  assert.deepEqual(getReachableRoutes({ edges: [] }, "A", 10), { A: start });
  assert.deepEqual(getReachableRoutes({ edges: [edge("A", "B", "L", 1)] }, "Z", 10), { Z: start });
});

test("制限時間までに着ける駅だけを返す（駅間はどちらの向きにも通れる）", () => {
  const edges = [edge("A", "B", "L", 3), edge("B", "C", "L", 3)];
  assert.deepEqual(times({ edges }, "C", 5), { C: 0, B: 3 });
  assert.deepEqual(times({ edges }, "C", 6), { C: 0, B: 3, A: 6 }); // ちょうどは含める
});

test("路線が変わるときは、乗り換え時間を足す", () => {
  const edges = [edge("A", "B", "L1", 2), edge("B", "C", "L2", 2)];
  assert.equal(times({ edges }, "A").C, 4 + TRANSFER_MINUTES);
  assert.equal(times({ edges }, "A", 100, 10).C, 4 + 10);
  assert.deepEqual(getReachableRoutes({ edges }, "A", 100).C, {
    time: 4 + TRANSFER_MINUTES,
    transfers: 1,
    steps: [
      { station: "B", line: "L1", minutes: 2, transfer: false },
      { station: "C", line: "L2", minutes: 2, transfer: true },
    ],
  });
});

test("乗り換えの時間も含めて、一番早い経路を選ぶ", () => {
  const edges = [
    edge("A", "B", "L1", 1),
    edge("B", "D", "L2", 1), // 近いが乗り換えが必要: 1 + 5 + 1 = 7 分
    edge("A", "C", "L1", 2),
    edge("C", "D", "L1", 2), // 遠回りでも乗り換えなし: 4 分
  ];
  const { time, steps } = getReachableRoutes({ edges }, "A", 100).D;
  assert.equal(time, 4);
  assert.deepEqual(steps.map((s) => s.station), ["C", "D"]);
});

test("早く着ける路線が駅ごとに違っても、その先まで正しく比べる", () => {
  // B には L1 のほうが早く着くが、その先の C へは、遅い L2 に乗り続けるほうが早い
  const edges = [edge("A", "B", "L1", 3), edge("A", "B", "L2", 4), edge("B", "C", "L2", 2)];
  assert.deepEqual(times({ edges }, "A"), { A: 0, B: 3, C: 6 });
});

test("同じ時間なら、乗り換えの少ない経路を選ぶ", () => {
  const edges = [
    edge("A", "B", "L1", 1),
    edge("B", "C", "L2", 1), // 1 + 5 + 1 = 7 分
    edge("A", "C", "L3", 7), // 乗り換えなしで 7 分
  ];
  const { time, transfers } = getReachableRoutes({ edges }, "A", 100).C;
  assert.deepEqual([time, transfers], [7, 0]);
});

test("0.1 分単位の足し算で、小数の誤差が出ない", () => {
  const edges = [edge("A", "B", "L", 0.1), edge("B", "C", "L", 0.2), edge("C", "D", "L", 0.3)];
  assert.deepEqual(times({ edges }, "A", 0.6), { A: 0, B: 0.1, C: 0.3, D: 0.6 });
});

test("直通運転は、決められた向きだけ乗り換えにならない（逆向きも同じ）", () => {
  const network: Network = {
    edges: [edge("A", "B", "L1", 2), edge("B", "C", "L2", 2), edge("B", "D", "L2", 2)],
    throughs: [["B", "L1", ["A"], "L2", ["C"]]],
  };
  assert.equal(times(network, "A").C, 4);
  assert.equal(times(network, "C").A, 4);
  // D へは直通しない。直通で C まで行って戻るのも、折り返しなので乗り換えになる
  assert.equal(times(network, "A").D, 4 + TRANSFER_MINUTES);
});

test("同じ路線でも、列車が分かれている駅では乗り換えになる", () => {
  // B で、A・C 方面と D 方面に枝分かれしている
  const network: Network = {
    edges: [edge("A", "B", "L", 2), edge("B", "C", "L", 2), edge("B", "D", "L", 2)],
    splits: [["B", "L", ["A"], ["D"]]],
  };
  assert.equal(times(network, "A").C, 4);
  assert.equal(times(network, "A").D, 4 + TRANSFER_MINUTES);
  assert.equal(times(network, "D").A, 4 + TRANSFER_MINUTES);
});

test("来た駅へ折り返すときは乗り換えになる", () => {
  // 急行は A→C。B へは、C から各駅停車で 1 駅戻る
  const edges = [edge("A", "C", "L 急行", 5), edge("A", "B", "L", 20), edge("B", "C", "L", 2)];
  assert.equal(times({ edges }, "A").B, 5 + TRANSFER_MINUTES + 2);
  // 直通運転でつながっていても、同じ駅へ戻るなら乗り換えになる
  const back: Network = {
    edges: [edge("A", "B", "L1", 9), edge("A", "B", "L2", 1), edge("A", "C", "L1", 1)],
    throughs: [["B", "L1", ["A"], "L2", ["A"]]],
  };
  assert.equal(times(back, "B").C, Math.min(9 + 1, 1 + TRANSFER_MINUTES + 1));
});

test("歩いて別の駅へ行き、そこから列車に乗れる", () => {
  const network: Network = {
    edges: [edge("A", "B", "L1", 2), edge("X", "Y", "L2", 2)],
    walks: [["B", "X", 3]],
  };
  // 列車に乗った後なら、歩いた先で乗るときに乗り換え時間がかかる
  const { time, transfers, steps } = getReachableRoutes(network, "A", 100).Y;
  assert.deepEqual([time, transfers], [2 + 3 + TRANSFER_MINUTES + 2, 1]);
  assert.deepEqual(steps, [
    { station: "B", line: "L1", minutes: 2, transfer: false },
    { station: "X", line: null, minutes: 3, transfer: false },
    { station: "Y", line: "L2", minutes: 2, transfer: true },
  ]);
  // 出発駅から歩くときは、最初に乗る列車なので、乗り換え時間はかからない
  assert.deepEqual(times(network, "B"), { B: 0, A: 2, X: 3, Y: 5 });
});

test("続けては歩かない・使える列車がない駅へは歩かない", () => {
  const network: Network = {
    edges: [edge("A", "B", "L1", 2), edge("C", "D", "L2", 2), edge("E", "F", "L3", 2)],
    walks: [["B", "C", 3], ["C", "E", 1], ["B", "Z", 1]],
  };
  const reached = times(network, "B", 10);
  assert.equal(reached.C, 3);
  assert.equal(reached.E, undefined); // B→C→E と続けて歩くことになる
  assert.equal(reached.Z, undefined); // Z には駅間がない（絞り込みで外した路線の駅など）
});
