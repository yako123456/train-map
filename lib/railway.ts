// アプリが使う路線データ（data/*.json）を、型を付けて読み込む

import railway from "../data/railway.json";
import kana from "../data/station-kana.json";
import type { Line } from "./lines";
import type { Network } from "./search";
import { linesByStation, type Station } from "./stations";

// JSON の型では [緯度, 経度] などの組が配列になるため、アプリの型として扱い直す
const data = railway as unknown as Required<Network> & {
  source: string;
  lines: Record<string, Line>;
  stations: Record<string, Station>;
};

export const { lines, stations, source: dataSource } = data;
export const network: Required<Network> = data;

// 駅IDごとの読み仮名と、通る路線名
export const stationKana: Record<string, string> = kana;
export const stationLines = linesByStation(data.edges, lines);
