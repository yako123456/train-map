import type { Edge } from "./search";

/** 路線の種類。local は、急行などの速達列車につく「同じ路線の各駅停車の路線名」 */
export type Line = { kind: "jr" | "subway" | "other"; local?: string };

// 路線の絞り込み条件
export const LINE_FILTERS = {
  all: "すべての路線",
  jr: "JR のみ",
  "no-jr": "JR 以外のみ",
  "no-subway": "地下鉄を除く",
} as const;

export type LineFilter = keyof typeof LINE_FILTERS;

const MATCHES: Record<LineFilter, (kind: Line["kind"]) => boolean> = {
  all: () => true,
  jr: (kind) => kind === "jr",
  "no-jr": (kind) => kind !== "jr",
  "no-subway": (kind) => kind !== "subway",
};

// 条件に合う路線の駅間だけを残す
export function filterEdges(edges: Edge[], lines: Record<string, Line>, filter: LineFilter): Edge[] {
  return edges.filter((e) => MATCHES[filter](lines[e.line].kind));
}
