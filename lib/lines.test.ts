import { test } from "node:test";
import assert from "node:assert/strict";
import { filterEdges, isJRLine, isSubwayLine } from "./lines.ts";

test("JR の路線を判定する", () => {
  assert.equal(isJRLine("東日本旅客鉄道 中央線"), true);
  assert.equal(isJRLine("東海旅客鉄道 御殿場線"), true);
  assert.equal(isJRLine("京王電鉄 京王線"), false);
});

test("地下鉄の路線を判定する（都営の路面電車・新交通は除く）", () => {
  assert.equal(isSubwayLine("東京地下鉄 3号線銀座線"), true);
  assert.equal(isSubwayLine("東京都 12号線大江戸線"), true);
  assert.equal(isSubwayLine("横浜市 1号線"), true);
  assert.equal(isSubwayLine("東京都 荒川線"), false);
  assert.equal(isSubwayLine("東京都 日暮里・舎人ライナー"), false);
  assert.equal(isSubwayLine("東日本旅客鉄道 山手線"), false);
});

test("条件で駅間を絞り込む", () => {
  const edges = [
    { from: "A", to: "B", line: "東日本旅客鉄道 中央線", time: 1 },
    { from: "B", to: "C", line: "東京地下鉄 3号線銀座線", time: 1 },
    { from: "C", to: "D", line: "京王電鉄 京王線", time: 1 },
  ];
  const lines = (f: Parameters<typeof filterEdges>[1]) => filterEdges(edges, f).map((e) => e.to);
  assert.deepEqual(lines("all"), ["B", "C", "D"]);
  assert.deepEqual(lines("jr"), ["B"]);
  assert.deepEqual(lines("no-jr"), ["C", "D"]);
  assert.deepEqual(lines("no-subway"), ["B", "D"]);
});
