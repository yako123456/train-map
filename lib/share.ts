import { LINE_FILTERS, type LineFilter } from "./lines.ts";

export const MAX_MINUTES = 180;
export const TRANSFER_CHOICES = [3, 5, 10] as const;
export type TransferMinutes = (typeof TRANSFER_CHOICES)[number];

// 検索条件（URL に入れて共有できるもの）
export type Query = {
  from: string;
  // 待ち合わせモードのときの 2 つ目の出発駅
  from2: string | null;
  minutes: number;
  transfer: TransferMinutes;
  lines: LineFilter;
};

// 入力された時間（分）を数値にする。範囲外・整数でない場合は null
export function parseMinutes(value: string): number | null {
  if (value.trim() === "") return null;
  const minutes = Number(value);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_MINUTES) return null;
  return minutes;
}

/**
 * URL のクエリ文字列から検索条件を読み取る。
 * 駅IDがデータに無い、時間が範囲外など、不正な値があれば null（または初期値）にする。
 */
export function parseQuery(search: string, stationExists: (id: string) => boolean): Query | null {
  const params = new URLSearchParams(search);
  const from = params.get("from");
  const minutes = parseMinutes(params.get("min") ?? "");
  if (from === null || !stationExists(from) || minutes === null) return null;

  const from2Raw = params.get("from2");
  const from2 = from2Raw !== null && stationExists(from2Raw) && from2Raw !== from ? from2Raw : null;

  const transferRaw = Number(params.get("tr"));
  const transfer = TRANSFER_CHOICES.find((t) => t === transferRaw) ?? 5;

  const linesRaw = params.get("lines") ?? "all";
  const lines = (Object.hasOwn(LINE_FILTERS, linesRaw) ? linesRaw : "all") as LineFilter;

  return { from, from2, minutes, transfer, lines };
}

// 検索条件をクエリ文字列にする（初期値のものは省く）
export function serializeQuery(query: Query): string {
  const params = new URLSearchParams();
  params.set("from", query.from);
  if (query.from2 !== null) params.set("from2", query.from2);
  params.set("min", String(query.minutes));
  if (query.transfer !== 5) params.set("tr", String(query.transfer));
  if (query.lines !== "all") params.set("lines", query.lines);
  return params.toString();
}
