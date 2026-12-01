import type { Edge } from "./search";

// 路線の絞り込み条件
export const LINE_FILTERS = {
  all: "すべての路線",
  jr: "JR のみ",
  "no-jr": "JR 以外のみ",
  "no-subway": "地下鉄を除く",
} as const;

export type LineFilter = keyof typeof LINE_FILTERS;

// 路線名は「事業者名 路線名」の形（例: 「東日本旅客鉄道 中央線」）
const operatorOf = (line: string) => line.slice(0, line.indexOf(" "));

// JR（東日本旅客鉄道・東海旅客鉄道など）の路線か
export function isJRLine(line: string): boolean {
  return operatorOf(line).includes("旅客鉄道");
}

// 地下鉄の路線か（東京メトロ・都営地下鉄・横浜市営地下鉄）
export function isSubwayLine(line: string): boolean {
  const operator = operatorOf(line);
  if (operator === "東京地下鉄" || operator === "横浜市") return true;
  // 都営は「1号線浅草線」のような番号つきの路線だけが地下鉄（荒川線・日暮里・舎人ライナーは除く）
  return operator === "東京都" && /^\d+号線/.test(line.slice(operator.length + 1));
}

// 条件に合う駅間だけを残す
export function filterEdges(edges: Edge[], filter: LineFilter): Edge[] {
  switch (filter) {
    case "jr":
      return edges.filter((e) => isJRLine(e.line));
    case "no-jr":
      return edges.filter((e) => !isJRLine(e.line));
    case "no-subway":
      return edges.filter((e) => !isSubwayLine(e.line));
    default:
      return edges;
  }
}
