"use client";

import {
  MapContainer,
  TileLayer,
  CircleMarker,
  Polyline,
  Popup,
  Tooltip,
  useMap,
} from "react-leaflet";
import { useEffect } from "react";
import L from "leaflet";
import type { StationMarker } from "../lib/stations";

// 駅の種類ごとの点の色（JR: 緑 / JR以外: 青 / 両方: 赤）。凡例（app/page.tsx）と同じ色にする
const KIND_COLORS = {
  jr: "#16a34a",
  other: "#2563eb",
  both: "#dc2626",
} as const;

// 経路の区間ごとの線の色（実際の路線カラーではなく、区間を見分けるための色）
export const ROUTE_COLORS = ["#f59e0b", "#7c3aed", "#0891b2", "#db2777", "#65a30d"];

// 地図に引く経路の 1 区間（駅の座標の並び）
export type RouteLine = { positions: [number, number][]; color: string };

// 検索結果が変わったら、地図の表示範囲を合わせる（地図自体は作り直さない）
function FitView({
  position,
  stationMarkers,
}: {
  position: [number, number] | null;
  stationMarkers: StationMarker[];
}) {
  const map = useMap();

  useEffect(() => {
    const points = position ? [position, ...stationMarkers.map((m) => m.position)] : [];
    if (points.length > 1) {
      // 駅が複数あるときは、全部が入るように範囲を合わせる
      map.fitBounds(L.latLngBounds(points).pad(0.1));
    } else if (position) {
      map.setView(position, 13);
    }
  }, [map, position, stationMarkers]);

  return null;
}

// 経路を選んだとき、経路全体が見えるように地図を合わせる（検索パネルに隠れる部分は避ける）
function FitRoute({ route }: { route: RouteLine[] }) {
  const map = useMap();

  useEffect(() => {
    const points = route.flatMap((r) => r.positions);
    if (points.length < 2) return;

    const container = map.getContainer().getBoundingClientRect();
    const panel = document.querySelector("[data-search-panel]")?.getBoundingClientRect();
    const margin = 40;
    let topLeft: [number, number] = [margin, margin];
    let bottomRight: [number, number] = [margin, margin];
    if (panel) {
      // パネルが右側にある（PC）なら右を、上側にある（スマホ）なら上を空ける
      if (panel.left > container.left + container.width / 2) {
        bottomRight = [container.right - panel.left + margin, margin];
      } else {
        topLeft = [margin, panel.bottom - container.top + margin];
      }
    }
    map.flyToBounds(L.latLngBounds(points), {
      paddingTopLeft: topLeft,
      paddingBottomRight: bottomRight,
      maxZoom: 15,
      duration: 0.5,
    });
  }, [map, route]);

  return null;
}

export default function Map({
  position,
  startName,
  stationMarkers,
  selectedId,
  onSelect,
  route,
  transferPoints,
}: {
  position: [number, number] | null;
  startName: string | null;
  stationMarkers: StationMarker[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  route: RouteLine[];
  transferPoints: [number, number][];
}) {
  const hasRoute = route.length > 0;

  return (
    <div className="h-full w-full">
      {/* 駅が多くても軽く描けるように Canvas で描画する */}
      <MapContainer center={[35.6895, 139.6917]} zoom={10} preferCanvas className="h-full w-full">
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        />

        <FitView position={position} stationMarkers={stationMarkers} />
        <FitRoute route={route} />

        {stationMarkers.map((marker) => {
          const selected = marker.id === selectedId;
          return (
            <CircleMarker
              key={marker.id}
              center={marker.position}
              radius={selected ? 9 : 6}
              pathOptions={{
                color: selected ? "black" : "white",
                weight: selected ? 2.5 : 1.5,
                fillColor: KIND_COLORS[marker.kind],
                // 経路を表示している間は、ほかの駅を薄くして経路を目立たせる
                fillOpacity: hasRoute && !selected ? 0.35 : 0.9,
                opacity: hasRoute && !selected ? 0.5 : 1,
              }}
              eventHandlers={{ click: () => onSelect(marker.id) }}
            >
              <Popup>
                {marker.name}
                <br />
                約{marker.time}分
                {marker.transfers > 0 && `・乗り換え${marker.transfers}回`}
              </Popup>
            </CircleMarker>
          );
        })}

        {/* 経路: 白い縁取りの上に区間ごとの色で線を引く */}
        {route.map((r, i) => (
          <Polyline
            key={`outline-${i}`}
            positions={r.positions}
            pathOptions={{ color: "white", weight: 9, opacity: 0.9 }}
            interactive={false}
          />
        ))}
        {route.map((r, i) => (
          <Polyline
            key={`line-${i}`}
            positions={r.positions}
            pathOptions={{ color: r.color, weight: 5, opacity: 1 }}
            interactive={false}
          />
        ))}
        {transferPoints.map((p, i) => (
          <CircleMarker
            key={`transfer-${i}`}
            center={p}
            radius={5}
            pathOptions={{ color: "black", weight: 2, fillColor: "white", fillOpacity: 1 }}
            interactive={false}
          />
        ))}

        {/* 出発駅は黒い点で示す（到達可能駅の一覧には含めない） */}
        {position && (
          <CircleMarker
            center={position}
            radius={8}
            pathOptions={{ color: "white", weight: 2, fillColor: "black", fillOpacity: 1 }}
          >
            <Tooltip permanent direction="left" offset={[-8, 0]}>
              出発：{startName}
            </Tooltip>
          </CircleMarker>
        )}
      </MapContainer>
    </div>
  );
}
