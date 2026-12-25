import { test } from "node:test";
import assert from "node:assert/strict";
import { filterEdges, type Line, type LineFilter } from "./lines.ts";

test("条件に合う路線の駅間だけを残す", () => {
  const lines: Record<string, Line> = {
    JR中央線快速: { kind: "jr" },
    東京メトロ銀座線: { kind: "subway" },
    京王線: { kind: "other" },
  };
  const edges = Object.keys(lines).map((line) => ({ from: "A", to: "B", line, time: 1 }));
  const remaining = (filter: LineFilter) => filterEdges(edges, lines, filter).map((e) => e.line);
  assert.deepEqual(remaining("all"), ["JR中央線快速", "東京メトロ銀座線", "京王線"]);
  assert.deepEqual(remaining("jr"), ["JR中央線快速"]);
  assert.deepEqual(remaining("no-jr"), ["東京メトロ銀座線", "京王線"]);
  assert.deepEqual(remaining("no-subway"), ["JR中央線快速", "京王線"]);
});
