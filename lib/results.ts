// 待ち合わせの並び順: 長いほうの時間（公平さ）/ 合計時間
export type MeetingSort = "max" | "sum";

export type MeetingTimes = { id: string; a: number; b: number };

/**
 * 2 つの出発駅の両方から行ける駅を返す（出発駅そのものは除く）。
 * 並び順は sort に従い、同じなら合計 → 駅ID の順。
 */
export function meetingStations(
  timesA: Record<string, number>,
  timesB: Record<string, number>,
  exclude: string[],
  sort: MeetingSort
): MeetingTimes[] {
  const key = (m: MeetingTimes) => (sort === "max" ? Math.max(m.a, m.b) : m.a + m.b);
  return Object.keys(timesA)
    .filter((id) => timesB[id] !== undefined && !exclude.includes(id))
    .map((id) => ({ id, a: timesA[id], b: timesB[id] }))
    .sort((x, y) => key(x) - key(y) || x.a + x.b - (y.a + y.b) || x.id.localeCompare(y.id));
}

// 所要時間の色分け（近い: 緑 → 遠い: 赤）。段階の数 = 色の数
export const TIME_COLORS = ["#1a9850", "#66bd63", "#a6d96a", "#fdae61", "#f46d43", "#d73027"];

// 上限時間を段階に分けたときの、各段階の上限（分）。例: 60分 → [10, 20, 30, 40, 50, 60]
export function timeBands(maxMinutes: number): number[] {
  const n = TIME_COLORS.length;
  return Array.from({ length: n }, (_, i) => Math.round((maxMinutes * (i + 1)) / n));
}

// 所要時間に対応する色
export function timeColor(minutes: number, maxMinutes: number): string {
  const bands = timeBands(maxMinutes);
  const index = bands.findIndex((limit) => minutes <= limit);
  return TIME_COLORS[index === -1 ? TIME_COLORS.length - 1 : index];
}

// 徒歩の速さ（メートル/分）と、到達範囲の円の半径の上限（メートル）
export const WALK_METERS_PER_MINUTE = 80;
export const MAX_WALK_METERS = 1000;

// 残り時間で駅から歩ける範囲の半径（メートル）
export function walkRadius(remainingMinutes: number): number {
  return Math.max(0, Math.min(remainingMinutes * WALK_METERS_PER_MINUTE, MAX_WALK_METERS));
}
