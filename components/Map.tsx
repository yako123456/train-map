"use client";

import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from "react-leaflet";
import { useEffect } from "react";
import L from "leaflet";

type StationMarker = {
  id: string;
  name: string;
  time: number;
  position: [number, number];
  kind: "jr" | "other" | "both";
};

// 駅の種類ごとの点の色（JR: 緑 / JR以外: 青 / 両方: 赤）
const KIND_COLORS = {
  jr: "#16a34a",
  other: "#2563eb",
  both: "#dc2626",
} as const;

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
    if (stationMarkers.length > 1) {
      // 駅が複数あるときは、全部が入るように範囲を合わせる
      map.fitBounds(L.latLngBounds(stationMarkers.map((m) => m.position)).pad(0.1));
    } else if (position) {
      map.setView(position, 13);
    }
  }, [map, position, stationMarkers]);

  return null;
}

export default function Map({
  position,
  stationMarkers,
}: {
  position: [number, number] | null;
  stationMarkers: StationMarker[];
}) {
  return (
    <div style={{ height: "100vh", width: "100vw" }}>
      <MapContainer
        center={[35.6895, 139.6917]}
        zoom={10}
        style={{ height: "100%", width: "100%" }}
      >
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        />

        <FitView position={position} stationMarkers={stationMarkers} />

        {stationMarkers.map((marker) => (
          <CircleMarker
            key={marker.id}
            center={marker.position}
            radius={6}
            pathOptions={{
              color: "white",
              weight: 1.5,
              fillColor: KIND_COLORS[marker.kind],
              fillOpacity: 0.9,
            }}
          >
            <Popup>
              {marker.name}
              <br />
              約{marker.time}分
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}
