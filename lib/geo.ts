import type { Station } from "./stations";

// 2 点間の距離（メートル）。[緯度, 経度]
export function distanceMeters(a: [number, number], b: [number, number]): number {
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad;
  const dLng = (b[1] - a[1]) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// 一番近い駅の ID と距離（メートル）。駅が無ければ null
export function nearestStation(
  stations: Record<string, Station>,
  position: [number, number]
): { id: string; meters: number } | null {
  let result: { id: string; meters: number } | null = null;
  for (const [id, station] of Object.entries(stations)) {
    const meters = distanceMeters(position, station.position);
    if (result === null || meters < result.meters) result = { id, meters };
  }
  return result;
}
