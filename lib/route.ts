import type { Edge, RouteStep } from "./search";

/** 経路のうち、同じ列車に乗り続ける区間（または歩く区間） */
export type RouteSegment = {
  line: string | null; // 歩く区間は null
  from: string;
  to: string;
  stations: string[]; // 停まる駅（from と to を含む）
  minutes: number; // 乗っている（歩いている）時間。乗り換え時間は含まない
  transfer: boolean; // 前の列車から乗り換える
  through: boolean; // 前の区間から直通運転でそのまま乗っている
};

// 経路を、路線が変わる・乗り換える・歩く駅で区切った区間の一覧にする
export function summarizeRoute(start: string, steps: RouteStep[]): RouteSegment[] {
  const segments: RouteSegment[] = [];
  let from = start;
  for (const { station, line, minutes, transfer } of steps) {
    const last = segments.at(-1);
    if (last && line !== null && last.line === line && !transfer) {
      last.to = station;
      last.stations.push(station);
      last.minutes = Math.round((last.minutes + minutes) * 10) / 10;
    } else {
      const through = last !== undefined && last.line !== null && line !== null && !transfer;
      segments.push({ line, from, to: station, stations: [from, station], minutes, transfer, through });
    }
    from = station;
  }
  return segments;
}

// 区間の線を地図に引くための駅の並び（急行などが通過する駅も入れて、線路に沿わせる）
export function stationsAlong({ line, stations }: RouteSegment, edges: Edge[]): string[] {
  return stations.flatMap((to, i) => {
    if (i === 0) return [to];
    const from = stations[i - 1];
    const edge = edges.find(
      (e) =>
        e.line === line &&
        ((e.from === from && e.to === to) || (e.from === to && e.to === from)),
    );
    const via = edge?.via ?? [];
    return [...(edge?.from === from ? via : [...via].reverse()), to];
  });
}
