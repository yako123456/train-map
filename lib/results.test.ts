import { test } from "node:test";
import assert from "node:assert/strict";
import { meetingStations, timeBands, timeColor, TIME_COLORS, walkRadius } from "./results.ts";
import { distanceMeters, nearestStation } from "./geo.ts";

test("待ち合わせ: 両方から行ける駅だけを、出発駅を除いて返す", () => {
  const a = { A: 0, X: 10, Y: 2, B: 8 };
  const b = { B: 0, X: 3, Y: 15, A: 8 };
  assert.deepEqual(
    meetingStations(a, b, ["A", "B"], "max").map((m) => m.id),
    ["X", "Y"]
  );
  assert.deepEqual(
    meetingStations(a, b, ["A", "B"], "sum").map((m) => m.id),
    ["X", "Y"]
  );
  const c = { A: 0, X: 1, Y: 5 };
  const d = { B: 0, X: 12, Y: 6 };
  assert.deepEqual(meetingStations(c, d, [], "max").map((m) => m.id), ["Y", "X"]);
  assert.deepEqual(meetingStations(c, d, [], "sum").map((m) => m.id), ["Y", "X"]);
  const e = { X: 1, Y: 7 };
  const f = { X: 9, Y: 4 };
  assert.deepEqual(meetingStations(e, f, [], "max").map((m) => m.id), ["Y", "X"]);
  assert.deepEqual(meetingStations(e, f, [], "sum").map((m) => m.id), ["X", "Y"]);
});

test("所要時間の色分け: 上限時間を等分し、近いほど最初の色", () => {
  assert.deepEqual(timeBands(60), [10, 20, 30, 40, 50, 60]);
  assert.equal(timeColor(0, 60), TIME_COLORS[0]);
  assert.equal(timeColor(10, 60), TIME_COLORS[0]);
  assert.equal(timeColor(11, 60), TIME_COLORS[1]);
  assert.equal(timeColor(60, 60), TIME_COLORS.at(-1));
});

test("徒歩範囲の半径は 0〜1000m", () => {
  assert.equal(walkRadius(0), 0);
  assert.equal(walkRadius(5), 400);
  assert.equal(walkRadius(100), 1000);
  assert.equal(walkRadius(-1), 0);
});

test("距離と最寄り駅", () => {
  // 東京駅〜有楽町駅はおよそ 800m
  const d = distanceMeters([35.6812, 139.7671], [35.675, 139.763]);
  assert.ok(d > 600 && d < 1000, String(d));
  const stations = {
    a: { name: "A", position: [35.0, 139.0] as [number, number], kind: "jr" as const },
    b: { name: "B", position: [35.1, 139.1] as [number, number], kind: "jr" as const },
  };
  assert.equal(nearestStation(stations, [35.09, 139.09])?.id, "b");
  assert.equal(nearestStation({}, [35, 139]), null);
});
