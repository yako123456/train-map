import { test } from "node:test";
import assert from "node:assert/strict";
import { distanceMeters, nearestStation } from "./geo.ts";
import type { Station } from "./stations.ts";

test("2 点間の距離をメートルで返す", () => {
  // 東京駅〜新宿駅はおよそ 6.2km
  const d = distanceMeters([35.6812, 139.7671], [35.6896, 139.7006]);
  assert.ok(d > 5900 && d < 6400, String(d));
  assert.equal(distanceMeters([35, 139], [35, 139]), 0);
});

test("一番近い駅を返す。駅が無ければ null", () => {
  const stations: Record<string, Station> = {
    "1": { name: "東京", position: [35.6812, 139.7671], kind: "both" },
    "2": { name: "新宿", position: [35.6896, 139.7006], kind: "both" },
  };
  assert.equal(nearestStation(stations, [35.69, 139.7])?.id, "2");
  assert.equal(nearestStation({}, [35.69, 139.7]), null);
});
