import type { Edge } from "./search";

export type StationKind = "jr" | "other" | "both";

export type Station = { name: string; position: [number, number]; kind: StationKind };

// 入力された駅名を検索用に整える（前後の空白と末尾の「駅」を取り除く）
export function normalizeStationName(input: string): string {
  return input.trim().replace(/駅$/, "").trim();
}

// 入力された駅名に一致する駅IDをすべて返す（同じ名前の駅が別の場所にある場合は複数になる）
export function findStationIds(stations: Record<string, Station>, input: string): string[] {
  const name = normalizeStationName(input);
  if (name === "") return [];
  return Object.keys(stations).filter((id) => stations[id].name === name);
}

// 駅IDごとに、その駅を通る路線名の一覧を返す
export function linesByStation(edges: Edge[]): Record<string, string[]> {
  const sets: Record<string, Set<string>> = {};
  for (const e of edges) {
    (sets[e.from] ??= new Set()).add(e.line);
    (sets[e.to] ??= new Set()).add(e.line);
  }
  const result: Record<string, string[]> = {};
  for (const [id, set] of Object.entries(sets)) result[id] = [...set].sort();
  return result;
}

// 同じ名前の駅を見分けるための表示名（例: 「赤坂（東京地下鉄 9号線千代田線）」）
export function stationLabel(name: string, lines: string[] = [], maxLines = 2): string {
  if (lines.length === 0) return name;
  const shown = lines.slice(0, maxLines).join("・");
  const more = lines.length > maxLines ? ` ほか${lines.length - maxLines}路線` : "";
  return `${name}（${shown}${more}）`;
}

// 駅の種類ごとの点の色（JR: 緑 / JR以外: 青 / 両方: 赤）
export const KIND_COLORS: Record<StationKind, string> = {
  jr: "#16a34a",
  other: "#2563eb",
  both: "#dc2626",
};

export const KIND_LABELS: Record<StationKind, string> = {
  jr: "JR",
  other: "JR以外",
  both: "両方",
};
