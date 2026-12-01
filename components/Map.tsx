"use client";

import {
  Circle,
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  Tooltip,
  useMap,
} from "react-leaflet";
import { useEffect, useRef } from "react";
import L from "leaflet";

// 地図に表示する到達可能駅
export type MapMarker = {
  id: string;
  name: string;
  position: [number, number];
  color: string;
  // ポップアップに出す所要時間など
  detail: string;
  // 到達範囲の円の半径（メートル）
  walkRadius: number;
};

// 出発駅（強調表示する）
export type MapStart = {
  id: string;
  name: string;
  position: [number, number];
  // ピンに出す文字（「出発」「A」「B」）
  label: string;
  walkRadius: number;
};

export type MapRoute = { positions: [number, number][]; color: string };

type Props = {
  markers: MapMarker[];
  starts: MapStart[];
  routes: MapRoute[];
  selectedId: string | null;
  showArea: boolean;
  // 検索条件が変わったときだけ表示範囲を合わせるためのキー
  fitKey: string;
  // 一覧から駅を選んだときに増える数。変わったら経路全体が見えるように拡大する
  zoomToRouteKey: number;
  onSelect: (id: string) => void;
  onSearchFrom: (id: string) => void;
};

const startIcon = (label: string) =>
  L.divIcon({
    className: "",
    html: `<div class="start-pin"><span>${label}</span></div>`,
    iconSize: [36, 44],
    iconAnchor: [18, 44],
    popupAnchor: [0, -40],
    tooltipAnchor: [18, -26],
  });

// 検索パネル（id="panel"）に隠れない範囲に駅が入るように、地図の余白を決める
// スマホではパネルが上に、PC では右に重なっている
function panelPadding(): L.FitBoundsOptions {
  const rect = document.getElementById("panel")?.getBoundingClientRect();
  if (!rect) return { padding: [20, 20] };
  return window.innerWidth < 640
    ? { paddingTopLeft: [20, rect.bottom + 10], paddingBottomRight: [20, 20] }
    : { paddingTopLeft: [20, 20], paddingBottomRight: [window.innerWidth - rect.left + 10, 20] };
}

// 検索結果が変わったら、地図の表示範囲を合わせる（地図自体は作り直さない）
function FitView({ fitKey, points }: { fitKey: string; points: [number, number][] }) {
  const map = useMap();
  const pointsRef = useRef(points);

  useEffect(() => {
    pointsRef.current = points;
  });

  useEffect(() => {
    const current = pointsRef.current;
    if (current.length > 1) {
      // 駅が複数あるときは、全部が入るように範囲を合わせる
      map.fitBounds(L.latLngBounds(current), panelPadding());
    } else if (current.length === 1) {
      map.setView(current[0], 13);
    }
  }, [map, fitKey]);

  return null;
}

// 一覧から駅を選んだら、経路全体が見えるように表示範囲を合わせる
function ZoomToRoute({ zoomKey, routes }: { zoomKey: number; routes: MapRoute[] }) {
  const map = useMap();
  const routesRef = useRef(routes);

  useEffect(() => {
    routesRef.current = routes;
  });

  useEffect(() => {
    const points = routesRef.current.flatMap((r) => r.positions);
    if (zoomKey === 0 || points.length === 0) return;
    map.flyToBounds(L.latLngBounds(points).pad(0.2), {
      ...panelPadding(),
      maxZoom: 14,
      duration: 0.6,
    });
  }, [map, zoomKey]);

  return null;
}

// 選んだ駅が画面外なら地図を動かし、ポップアップを開く
function FocusSelected({
  selectedId,
  markers,
  markerRefs,
}: {
  selectedId: string | null;
  markers: MapMarker[];
  markerRefs: React.RefObject<Record<string, L.CircleMarker | null>>;
}) {
  const map = useMap();

  useEffect(() => {
    if (selectedId === null) return;
    const marker = markers.find((m) => m.id === selectedId);
    if (!marker) return;
    if (!map.getBounds().contains(marker.position)) map.panTo(marker.position);
    markerRefs.current[selectedId]?.openPopup();
  }, [map, selectedId, markers, markerRefs]);

  return null;
}

function StationPopup({
  name,
  detail,
  onSearchFrom,
}: {
  name: string;
  detail: string;
  onSearchFrom?: () => void;
}) {
  return (
    <div className="text-sm">
      <p className="font-bold">{name}</p>
      <p>{detail}</p>
      {onSearchFrom && (
        <button
          type="button"
          onClick={onSearchFrom}
          className="mt-1 cursor-pointer rounded border border-gray-400 px-2 py-0.5 hover:bg-gray-100"
        >
          ここから探す
        </button>
      )}
    </div>
  );
}

export default function TrainMap({
  markers,
  starts,
  routes,
  selectedId,
  showArea,
  fitKey,
  zoomToRouteKey,
  onSelect,
  onSearchFrom,
}: Props) {
  const markerRefs = useRef<Record<string, L.CircleMarker | null>>({});
  const selected = markers.find((m) => m.id === selectedId);
  const points = [...starts.map((s) => s.position), ...markers.map((m) => m.position)];

  return (
    <div className="h-full w-full">
      {/* 駅が多くても軽く描けるように Canvas で描画する */}
      <MapContainer center={[35.6895, 139.6917]} zoom={10} preferCanvas className="h-full w-full">
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        />

        <FitView fitKey={fitKey} points={points} />
        <ZoomToRoute zoomKey={zoomToRouteKey} routes={routes} />
        <FocusSelected selectedId={selectedId} markers={markers} markerRefs={markerRefs} />

        {/* 到達範囲（駅から残り時間で歩ける範囲） */}
        {showArea &&
          [...starts, ...markers].map((m) =>
            m.walkRadius > 0 ? (
              <Circle
                key={`area-${m.id}`}
                center={m.position}
                radius={m.walkRadius}
                interactive={false}
                pathOptions={{
                  stroke: false,
                  fillColor: "color" in m ? m.color : "#111827",
                  fillOpacity: 0.15,
                }}
              />
            ) : null
          )}

        {routes.map((route, i) => (
          <Polyline
            key={i}
            positions={route.positions}
            interactive={false}
            pathOptions={{ color: route.color, weight: 5, opacity: 0.85 }}
          />
        ))}

        {markers.map((marker) => (
          <CircleMarker
            key={marker.id}
            ref={(ref) => {
              markerRefs.current[marker.id] = ref;
            }}
            center={marker.position}
            radius={marker.id === selectedId ? 9 : 6}
            eventHandlers={{ click: () => onSelect(marker.id) }}
            pathOptions={{
              color: marker.id === selectedId ? "#111827" : "white",
              weight: marker.id === selectedId ? 3 : 1.5,
              fillColor: marker.color,
              fillOpacity: 0.9,
            }}
          >
            <Popup>
              <StationPopup
                name={marker.name}
                detail={marker.detail}
                onSearchFrom={() => onSearchFrom(marker.id)}
              />
            </Popup>
          </CircleMarker>
        ))}

        {/* 選んだ駅は他の駅の点に隠れないように、もう一度上に描く */}
        {selected && (
          <CircleMarker
            center={selected.position}
            radius={9}
            interactive={false}
            pathOptions={{ color: "#111827", weight: 3, fillColor: selected.color, fillOpacity: 1 }}
          />
        )}

        {starts.map((start) => (
          <Marker
            key={`start-${start.id}`}
            position={start.position}
            icon={startIcon(start.label)}
            zIndexOffset={1000}
            title={`出発駅: ${start.name}`}
          >
            <Tooltip permanent direction="right" className="start-tooltip">
              {start.name}
            </Tooltip>
            <Popup>
              <StationPopup name={start.name} detail={`出発駅（${start.label}）`} />
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}
