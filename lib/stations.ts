import type { Edge } from "./search";

export type StationKind = "jr" | "other" | "both";

export type Station = { name: string; position: [number, number]; kind: StationKind };

// 地図と一覧に表示する到達可能駅
export type StationMarker = {
  id: string;
  name: string;
  time: number;
  // 乗り換えの回数（直通運転は数えない）
  transfers: number;
  position: [number, number];
  kind: StationKind;
};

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

// カタカナをひらがなにそろえる（読み仮名の検索用）
export function toHiragana(input: string): string {
  return input
    .normalize("NFKC")
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

// 入力途中の文字から駅の候補IDを返す。駅名（漢字）と読み仮名（ひらがな・カタカナ）のどちらでも探せる
// 並び順は 完全一致 → 前方一致 → 部分一致、同じ順位なら名前が短い順
export function suggestStationIds(
  stations: Record<string, Station>,
  input: string,
  kana: Record<string, string> = {},
  limit = 8,
): string[] {
  const query = normalizeStationName(input);
  if (query === "") return [];
  const kanaQuery = toHiragana(query).replace(/えき$/, "");

  const rankOf = (text: string | undefined, q: string) => {
    if (!text || q === "") return 3;
    if (text === q) return 0;
    if (text.startsWith(q)) return 1;
    if (text.includes(q)) return 2;
    return 3;
  };
  const ranks: Record<string, number> = {};
  for (const id of Object.keys(stations)) {
    const rank = Math.min(rankOf(stations[id].name, query), rankOf(kana[id], kanaQuery));
    if (rank < 3) ranks[id] = rank;
  }

  return Object.keys(ranks)
    .sort((a, b) => {
      const na = stations[a].name;
      const nb = stations[b].name;
      return ranks[a] - ranks[b] || na.length - nb.length || na.localeCompare(nb, "ja");
    })
    .slice(0, limit);
}
