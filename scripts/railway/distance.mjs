import { distanceMeters } from "../../lib/geo.ts";

/** 2 点間の直線距離（km）。座標は [緯度, 経度] */
export const distanceKm = (a, b) => distanceMeters(a, b) / 1000;
