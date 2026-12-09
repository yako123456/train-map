import type { RouteStep } from "./search";

/**
 * 同じ路線に乗り続ける区間。
 * through は、前の区間から直通運転でそのまま乗り継いだ（乗り換えなし）かどうか
 */
export type RouteSegment = {
  line: string;
  from: string;
  to: string;
  stops: number;
  through: boolean;
  // 区間で通る駅ID（from と to を含む）。地図に線を引くのに使う
  stations: string[];
};

// 経路を、路線が変わる・乗り換える駅で区切った区間の一覧にする
export function summarizeRoute(start: string, steps: RouteStep[]): RouteSegment[] {
  const segments: RouteSegment[] = [];
  let from = start;
  for (const step of steps) {
    const last = segments.at(-1);
    if (last && !step.transfer && last.line === step.line) {
      last.to = step.station;
      last.stops += 1;
      last.stations.push(step.station);
    } else {
      segments.push({
        line: step.line,
        from,
        to: step.station,
        stops: 1,
        through: last !== undefined && !step.transfer,
        stations: [from, step.station],
      });
    }
    from = step.station;
  }
  return segments;
}

// 乗り換えの回数（直通運転は数えない）
export function countTransfers(steps: RouteStep[]): number {
  return steps.filter((s) => s.transfer).length;
}
