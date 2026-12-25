"use client";

import { Fragment, memo, useCallback, useEffect, useMemo, useState } from "react";
import {
  CircleMarker,
  MapContainer,
  Pane,
  Polyline,
  Popup,
  TileLayer,
  Tooltip,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import { segmentColor, STATION_KINDS } from "../lib/colors";
import { network, stations } from "../lib/railway";
import { stationsAlong, type RouteSegment } from "../lib/route";
import type { StationMarker } from "../lib/stations";

const MARGIN = 40; // 地図の端から空ける幅（px）
const MIN_VISIBLE = 120; // パネルが大きくても、地図に残す幅・高さ（px）

// 検索パネルに隠れない範囲に地図を合わせるための余白
function visibleArea(map: L.Map): L.FitBoundsOptions {
  const container = map.getContainer().getBoundingClientRect();
  const panel = document.querySelector("[data-search-panel]")?.getBoundingClientRect();
  let top = MARGIN;
  let right = MARGIN;
  if (panel && panel.left > container.left + container.width / 2) {
    right += container.right - panel.left; // PC: パネルは右にある
  } else if (panel) {
    top += panel.bottom - container.top; // スマホ: パネルは上にある
  }
  return {
    paddingTopLeft: [MARGIN, Math.min(top, container.height - MARGIN - MIN_VISIBLE)],
    paddingBottomRight: [Math.min(right, container.width - MARGIN - MIN_VISIBLE), MARGIN],
  };
}

// OS で「動きを減らす」設定にしている人には、地図をアニメーションなしで動かす
const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// 検索したら、出発駅と行ける駅がすべて見えるように合わせる（地図自体は作り直さない）
function FitResult({ startId, markers }: { startId: string | null; markers: StationMarker[] }) {
  const map = useMap();

  useEffect(() => {
    if (startId === null) return;
    const points = [stations[startId].position, ...markers.map((m) => m.position)];
    map.fitBounds(L.latLngBounds(points), {
      ...visibleArea(map),
      maxZoom: 14,
      animate: prefersReducedMotion() ? false : undefined, // undefined は Leaflet の初期設定
    });
  }, [map, startId, markers]);

  return null;
}

// 駅を選んだら、そこまでの経路が見えるように合わせる
function FitRoute({ positions }: { positions: [number, number][] }) {
  const map = useMap();

  useEffect(() => {
    if (positions.length === 0) return;
    map.flyToBounds(L.latLngBounds(positions), {
      ...visibleArea(map),
      maxZoom: 15,
      duration: 0.5,
      animate: !prefersReducedMotion(),
    });
  }, [map, positions]);

  return null;
}

// 行ける駅の点。数が多いので、駅を選んだだけでは描き直さないように memo にする
const StationDots = memo(function StationDots({
  markers,
  faded,
  onClick,
}: {
  markers: StationMarker[];
  faded: boolean; // 経路を表示している間は、駅を薄くして経路を目立たせる
  onClick: (id: string) => void;
}) {
  return markers.map(({ id, position, kind }) => (
    <CircleMarker
      key={id}
      center={position}
      radius={6}
      pathOptions={{
        color: "white",
        weight: 1.5,
        fillColor: STATION_KINDS[kind].color,
        fillOpacity: faded ? 0.35 : 0.9,
        opacity: faded ? 0.5 : 1,
      }}
      eventHandlers={{ click: () => onClick(id) }}
    />
  ));
});

function TrainMap({
  startId,
  markers,
  selectedId,
  onSelect,
  route,
}: {
  startId: string | null;
  markers: StationMarker[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  route: RouteSegment[]; // 選んだ駅までの経路
}) {
  // 駅が多くても軽く描けるように Canvas を使う。指でも押しやすいように、点より少し広く反応させる
  const [renderer] = useState(() => L.canvas({ tolerance: 5 }));

  // 地図で駅を押したら、その駅の名前と時間を吹き出しで出す（選択をやめたら消す）
  const [popupId, setPopupId] = useState<string | null>(null);
  const selected = markers.find((m) => m.id === selectedId);
  const popup = popupId === selectedId ? selected : undefined;
  const handleDotClick = useCallback(
    (id: string) => {
      onSelect(id);
      setPopupId(id);
    },
    [onSelect],
  );

  const routeLines = useMemo(
    () =>
      route.map((segment, i) => ({
        positions: stationsAlong(segment, network.edges).map((id) => stations[id].position),
        color: segmentColor(segment.line, i),
        walk: segment.line === null,
      })),
    [route],
  );
  const routePositions = useMemo(() => routeLines.flatMap((l) => l.positions), [routeLines]);
  const changePoints = route
    .slice(1)
    .filter((segment) => !segment.through)
    .map((segment) => stations[segment.from].position);

  return (
    <MapContainer
      center={[35.6895, 139.6917]}
      zoom={10}
      renderer={renderer}
      className="h-full w-full"
    >
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      />

      <FitResult startId={startId} markers={markers} />
      <FitRoute positions={routePositions} />

      <StationDots markers={markers} faded={selected !== undefined} onClick={handleDotClick} />
      {popup && (
        <Popup
          key={popup.id}
          position={popup.position}
          offset={[0, -4]}
          eventHandlers={{
            remove: () => setPopupId((current) => (current === popup.id ? null : current)),
          }}
        >
          {popup.name}
          <br />約{popup.time}分{popup.transfers > 0 && `・乗り換え${popup.transfers}回`}
        </Popup>
      )}

      {/* 駅の点・経路の線・経路上の印の順に重ねる。
          経路は選び直すたびに作り直し（key）、線の重なり順がくずれないようにする */}
      <Pane name="route" style={{ zIndex: 410 }}>
        <Fragment key={selectedId}>
          {/* 白い縁取りの上に、区間ごとの色で線を引く（徒歩は点線） */}
          {routeLines.map(({ positions }, i) => (
            <Polyline
              key={`outline-${i}`}
              positions={positions}
              pathOptions={{ color: "white", weight: 9, opacity: 0.9 }}
              interactive={false}
            />
          ))}
          {routeLines.map(({ positions, color, walk }, i) => (
            <Polyline
              key={`line-${i}`}
              positions={positions}
              pathOptions={{ color, weight: 5, opacity: 1, dashArray: walk ? "1 8" : undefined }}
              interactive={false}
            />
          ))}
        </Fragment>
      </Pane>
      <Pane name="route-points" style={{ zIndex: 420 }}>
        <Fragment key={selectedId}>
          {changePoints.map((position, i) => (
            <CircleMarker
              key={i}
              center={position}
              radius={5}
              pathOptions={{ color: "black", weight: 2, fillColor: "white", fillOpacity: 1 }}
              interactive={false}
            />
          ))}
          {selected && (
            <CircleMarker
              center={selected.position}
              radius={9}
              pathOptions={{
                color: "black",
                weight: 2.5,
                fillColor: STATION_KINDS[selected.kind].color,
                fillOpacity: 1,
              }}
              interactive={false}
            />
          )}
        </Fragment>
        {/* 出発駅は黒い点で示す（行ける駅の一覧には含めない） */}
        {startId !== null && (
          <CircleMarker
            center={stations[startId].position}
            radius={8}
            pathOptions={{ color: "white", weight: 2, fillColor: "black", fillOpacity: 1 }}
            interactive={false}
          >
            <Tooltip
              key={startId}
              pane="tooltipPane"
              permanent
              direction="left"
              offset={[-8, 0]}
            >
              出発：{stations[startId].name}
            </Tooltip>
          </CircleMarker>
        )}
      </Pane>
    </MapContainer>
  );
}

// 駅名の入力中など、地図に関係ない変化では描き直さない
export default memo(TrainMap);
