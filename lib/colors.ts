import type { StationKind } from "./stations";

// 駅の種類ごとの点の色と名前（地図の点と、画面の凡例）
export const STATION_KINDS: Record<StationKind, { label: string; color: string }> = {
  jr: { label: "JR", color: "#16a34a" },
  other: { label: "JR以外", color: "#2563eb" },
  both: { label: "両方", color: "#dc2626" },
};

// 経路の区間ごとの色（実際の路線カラーではなく、区間を見分けるための色）。徒歩の区間は灰色にする
const ROUTE_COLORS = ["#f59e0b", "#7c3aed", "#0891b2", "#db2777", "#65a30d"];
const WALK_COLOR = "#6b7280";

export const segmentColor = (line: string | null, index: number) =>
  line === null ? WALK_COLOR : ROUTE_COLORS[index % ROUTE_COLORS.length];
