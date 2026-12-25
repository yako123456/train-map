import type { Line } from "./lines";
import type { Edge } from "./search";

export type StationKind = "jr" | "other" | "both";

export type Station = { name: string; position: [number, number]; kind: StationKind };

// 地図と一覧に表示する到達可能駅
export type StationMarker = {
  id: string;
  name: string;
  time: number;
  transfers: number; // 乗り換えの回数（直通運転は数えない）
  position: [number, number];
  kind: StationKind;
};

// 駅名を比べるための形にそろえる。前後の空白と末尾の「駅」を取り除き、
// 全角・半角の違いと、同じ駅でよく書き分けられる文字（霞ヶ関・霞ケ関・霞が関 など）の違いをなくす
export function normalizeStationName(input: string): string {
  return input
    .normalize("NFKC")
    .trim()
    .replace(/駅$/, "")
    .trim()
    .replace(/[ケが]/g, "ヶ")
    .replace(/ノ/g, "の")
    .replace(/ッ/g, "ツ")
    .replace(/龍/g, "竜")
    .replace(/螢/g, "蛍")
    .replace(/御/g, "お");
}

// 入力された駅名に一致する駅IDをすべて返す（同じ名前の駅が別の場所にある場合は複数になる）。
// 駅名が一致しなければ、読み仮名が一致する駅を探す
export function findStationIds(
  stations: Record<string, Station>,
  input: string,
  kana: Record<string, string> = {},
): string[] {
  const name = normalizeStationName(input);
  if (name === "") return [];
  const ids = Object.keys(stations);
  const byName = ids.filter((id) => normalizeStationName(stations[id].name) === name);
  if (byName.length > 0) return byName;
  const reading = toReading(input);
  return ids.filter((id) => kana[id] === reading);
}

// 駅IDごとに、その駅を通る路線名の一覧を返す（急行などは、各駅停車の路線名にまとめる）
export function linesByStation(
  edges: Edge[],
  lines: Record<string, Line>,
): Record<string, string[]> {
  const sets: Record<string, Set<string>> = {};
  for (const { from, to, line } of edges) {
    for (const id of [from, to]) (sets[id] ??= new Set()).add(lines[line].local ?? line);
  }
  const result: Record<string, string[]> = {};
  for (const [id, set] of Object.entries(sets)) result[id] = [...set].sort();
  return result;
}

// 同じ名前の駅を見分けるための表示名（例: 「赤坂（東京メトロ千代田線）」）
export function stationLabel(name: string, lines: string[] = [], maxLines = 2): string {
  if (lines.length === 0) return name;
  const shown = lines.slice(0, maxLines).join("・");
  const more = lines.length > maxLines ? ` ほか${lines.length - maxLines}路線` : "";
  return `${name}（${shown}${more}）`;
}

// 入力された読み仮名を、データの読み仮名（ひらがな・「えき」なし）と比べられる形にそろえる
export function toReading(input: string): string {
  return input
    .normalize("NFKC")
    .trim()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/(駅|えき)$/, "");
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
  const reading = toReading(input);

  const rankOf = (text: string | undefined, q: string) => {
    if (!text || q === "") return 3;
    if (text === q) return 0;
    if (text.startsWith(q)) return 1;
    if (text.includes(q)) return 2;
    return 3;
  };
  const ranks: Record<string, number> = {};
  for (const id of Object.keys(stations)) {
    const name = normalizeStationName(stations[id].name);
    const rank = Math.min(rankOf(name, query), rankOf(kana[id], reading));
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
