"use client";

import { memo } from "react";
import { segmentColor } from "../lib/colors";
import { stations } from "../lib/railway";
import type { RouteSegment } from "../lib/route";
import type { StationMarker } from "../lib/stations";

const nameOf = (id: string) => stations[id].name;

// 行ける駅の一覧。選んだ駅の下に経路の内訳を出す
function ResultList({
  markers,
  selectedId,
  onToggle,
  route,
  transferMinutes,
}: {
  markers: StationMarker[];
  selectedId: string | null;
  onToggle: (id: string) => void;
  route: RouteSegment[]; // 選んだ駅までの経路
  transferMinutes: number;
}) {
  return (
    <ul className="mt-1">
      {markers.map(({ id, name, time, transfers }) => {
        const selected = id === selectedId;
        return (
          // 画面の外の行は、見えるまでレイアウトを後回しにする（1000 駅を超えても重くならないように）
          <li
            key={id}
            id={`station-item-${id}`}
            className="[contain-intrinsic-size:auto_1.5rem] [content-visibility:auto]"
          >
            <button
              type="button"
              aria-expanded={selected}
              onClick={() => onToggle(id)}
              className={`flex w-full cursor-pointer items-baseline justify-between gap-2 rounded px-1 py-2 text-left hover:bg-gray-100 sm:py-0.5 ${selected ? "bg-gray-100 font-bold" : ""}`}
            >
              <span>{name}</span>
              <span className="shrink-0 text-xs text-gray-600">
                約{time}分{transfers > 0 && `・乗換${transfers}回`}
              </span>
            </button>
            {selected && <RouteDetail route={route} transferMinutes={transferMinutes} />}
          </li>
        );
      })}
    </ul>
  );
}

function RouteDetail({
  route,
  transferMinutes,
}: {
  route: RouteSegment[];
  transferMinutes: number;
}) {
  return (
    <ol className="mt-0.5 mb-1.5 ml-1 border-l-2 border-gray-300 pl-2 text-xs">
      {route.map((segment, i) => {
        const { line, from, to, minutes, transfer, through } = segment;
        const turnsBack = i > 0 && route[i - 1].stations.at(-2) === segment.stations[1];
        return (
          <li key={i} className="py-0.5">
            {through && <p className="text-gray-600">{nameOf(from)}から直通運転</p>}
            {transfer && (
              <p className="text-gray-600">
                {nameOf(from)}で{turnsBack ? "折り返し" : "乗り換え"}（+{transferMinutes}分）
              </p>
            )}
            <p>
              <span
                aria-hidden
                className="mr-1 inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: segmentColor(line, i) }}
              />
              {line ?? "徒歩"}
            </p>
            <p className="text-gray-600">
              {nameOf(from)} → {nameOf(to)}（{line !== null && `${segment.stations.length - 1}駅・`}約
              {Math.max(1, Math.round(minutes))}分）
            </p>
          </li>
        );
      })}
    </ol>
  );
}

// 駅が多いと描画に時間がかかるため、駅名の入力中などには描き直さない
export default memo(ResultList);
