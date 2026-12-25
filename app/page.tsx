"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import ResultList from "../components/ResultList";
import StationInput from "../components/StationInput";
import { STATION_KINDS } from "../lib/colors";
import { nearestStation } from "../lib/geo";
import { filterEdges, LINE_FILTERS, type LineFilter } from "../lib/lines";
import {
  dataSource,
  lines,
  network,
  stationKana,
  stationLines,
  stations,
} from "../lib/railway";
import { summarizeRoute, type RouteSegment } from "../lib/route";
import { getReachableRoutes, TRANSFER_MINUTES, type Reached } from "../lib/search";
import {
  findStationIds,
  stationLabel,
  suggestStationIds,
  type StationMarker,
} from "../lib/stations";

// 地図のライブラリ（Leaflet）はブラウザでしか動かないため、サーバー側では描画しない
const TrainMap = dynamic(() => import("../components/Map"), {
  ssr: false,
  loading: () => (
    <p className="flex h-full items-center justify-center text-sm text-gray-600">
      地図を読み込んでいます…
    </p>
  ),
});

const MAX_MINUTES = 180;

// 乗り換え 1 回ごとに足す時間の選択肢（分）
const TRANSFER_CHOICES = [3, 5, 10];

// 現在地から一番近い駅がこれより遠ければ、対象の範囲外とみなす（メートル）
const FAR_FROM_STATION_METERS = 5000;

// 検索の結果。後から条件を変えても説明がずれないように、検索したときの条件も一緒に持つ
type Result = {
  startId: string;
  startLabel: string;
  minutes: number;
  transferMinutes: number;
  lineFilter: LineFilter;
  markers: StationMarker[]; // 行ける駅（近い順。出発駅は含めない）
  routes: Record<string, Reached>;
};

const NO_MARKERS: StationMarker[] = [];
const NO_ROUTE: RouteSegment[] = [];

// 入力された時間（分）を数値にする。範囲外・数値でない場合は null
function parseMinutes(value: string): number | null {
  if (value.trim() === "") return null;
  const minutes = Number(value);
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > MAX_MINUTES) return null;
  return minutes;
}

// 出発駅の表示名。同じ名前の駅があるときだけ、路線名を添えて区別する
function startLabelOf(id: string): string {
  const { name } = stations[id];
  const hasSameName = findStationIds(stations, name).length > 1;
  return hasSameName ? stationLabel(name, stationLines[id]) : name;
}

export default function Home() {
  // 入力欄と検索条件。startId は候補などから選んだ出発駅（駅名を書き換えたら解除する）
  const [station, setStation] = useState("");
  const [startId, setStartId] = useState<string | null>(null);
  const [minutes, setMinutes] = useState("10");
  const [transferMinutes, setTransferMinutes] = useState(TRANSFER_MINUTES);
  const [lineFilter, setLineFilter] = useState<LineFilter>("all");

  const [result, setResult] = useState<Result | null>(null);
  const [selectedStation, setSelectedStation] = useState<string | null>(null);
  // 出発駅が 1 つに決まらないときに、選んでもらう駅
  const [choices, setChoices] = useState<{ message: string; ids: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  // スマホで地図を広く見るために、パネルを閉じられるようにする
  const [panelOpen, setPanelOpen] = useState(true);

  // 前の結果やお知らせを消してから、新しい内容だけを表示する
  function show(next: {
    result?: Result;
    choices?: { message: string; ids: string[] };
    error?: string;
  }) {
    setResult(next.result ?? null);
    setChoices(next.choices ?? null);
    setError(next.error ?? null);
    setNotice(null);
    setSelectedStation(null);
  }

  const showTimeError = () => show({ error: `時間は 1〜${MAX_MINUTES} 分で指定してください` });

  function search(id: string) {
    const maxMinutes = parseMinutes(minutes);
    if (maxMinutes === null) return showTimeError();

    const edges = filterEdges(network.edges, lines, lineFilter);
    const routes = getReachableRoutes({ ...network, edges }, id, maxMinutes, transferMinutes);
    const markers = Object.entries(routes)
      .filter(([stationId]) => stationId !== id)
      .sort(([, a], [, b]) => a.time - b.time)
      .map(([stationId, { time, transfers }]) => ({
        id: stationId,
        time: Math.round(time),
        transfers,
        ...stations[stationId],
      }));

    setStation(stations[id].name);
    setStartId(id);
    const startLabel = startLabelOf(id);
    show({
      result: { startId: id, startLabel, minutes: maxMinutes, transferMinutes, lineFilter, markers, routes },
    });
    // スマホでは、入力欄から離れてキーボードを閉じ、結果が見えるようにする
    const focused = document.activeElement;
    if (focused instanceof HTMLInputElement && window.matchMedia("(pointer: coarse)").matches) {
      focused.blur();
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (parseMinutes(minutes) === null) return showTimeError();
    if (startId !== null) return search(startId);
    if (station.trim() === "") return show({ error: "駅名を入力してください" });

    const ids = findStationIds(stations, station, stationKana);
    if (ids.length === 1) return search(ids[0]);
    if (ids.length > 1) {
      const message = "同じ名前の駅が複数あります。出発駅を選んでください。";
      return show({ choices: { message, ids } });
    }
    const similar = suggestStationIds(stations, station, stationKana);
    if (similar.length > 0) {
      const message = "入力した名前の駅はありません。近い名前の駅から選んでください。";
      return show({ choices: { message, ids: similar } });
    }
    show({ error: "駅が見つかりません（対象は首都圏の駅です。運休中の区間の駅は含みません）" });
  }

  // 現在地から一番近い駅を出発駅にして検索する（位置情報はブラウザの中だけで使い、外部には送らない）
  function locate() {
    if (!("geolocation" in navigator)) {
      return show({ error: "このブラウザでは現在地を取得できません" });
    }
    if (parseMinutes(minutes) === null) return showTimeError();

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        // 条件（JR のみ など）に合う路線の駅から選ぶ
        const edges = filterEdges(network.edges, lines, lineFilter);
        const usable = Object.fromEntries(
          edges.flatMap(({ from, to }) => [from, to]).map((id) => [id, stations[id]]),
        );
        const nearest = nearestStation(usable, [coords.latitude, coords.longitude]);
        if (!nearest || nearest.meters > FAR_FROM_STATION_METERS) {
          return show({ error: "近くに対象の駅がありません（首都圏の駅のみ対応しています）" });
        }
        search(nearest.id);
        // 検索でお知らせが消えるので、お知らせは検索の後に出す
        setNotice(
          `現在地から一番近い駅: ${stations[nearest.id].name}（約${(nearest.meters / 1000).toFixed(1)}km）`,
        );
      },
      () => {
        setLocating(false);
        show({
          error: "現在地を取得できませんでした（位置情報の利用が許可されているか確認してください）",
        });
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  }

  const selectedRoute = useMemo(
    () =>
      result && selectedStation
        ? summarizeRoute(result.startId, result.routes[selectedStation].steps)
        : NO_ROUTE,
    [result, selectedStation],
  );

  const toggleStation = useCallback(
    (id: string) => setSelectedStation((current) => (current === id ? null : id)),
    [],
  );

  // 地図で駅を選んだときも、一覧のその駅が見えるようにスクロールする
  useEffect(() => {
    if (selectedStation === null) return;
    document
      .getElementById(`station-item-${selectedStation}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [selectedStation]);

  return (
    <main className="relative h-dvh w-full">
      {/* スマホでは左上のズームボタンを避けて上に、PC では右上に置く（右下の地図の出典表示を隠さない） */}
      <div
        data-search-panel
        className="absolute top-2 right-2 left-14 z-[1000] flex max-h-[60dvh] flex-col rounded-lg bg-white text-sm text-black shadow-md sm:top-2.5 sm:right-2.5 sm:left-auto sm:max-h-[calc(100dvh-2.5rem)] sm:w-72"
      >
        <div className="flex items-center justify-between gap-2 border-b border-gray-200 px-2.5 py-1 sm:py-1.5">
          <h1 className="font-bold">電車で行ける駅マップ</h1>
          <button
            type="button"
            onClick={() => setPanelOpen((v) => !v)}
            aria-expanded={panelOpen}
            aria-controls="search-panel-body"
            className="cursor-pointer rounded px-3 py-2 text-xs text-gray-600 hover:bg-gray-100 sm:px-2 sm:py-0.5"
          >
            {panelOpen ? "閉じる" : "開く"}
          </button>
        </div>

        <div id="search-panel-body" hidden={!panelOpen} className="overflow-y-auto p-2.5">
          {/* スマホの入力欄は 16px 以上にする（iPhone では、これより小さいと入力時に画面が拡大される） */}
          <form noValidate onSubmit={handleSubmit} className="flex flex-wrap items-end gap-2">
            <div className="flex min-w-0 basis-full flex-col gap-1">
              <span className="flex items-center justify-between">
                <label htmlFor="station-input" className="text-xs text-gray-600">
                  出発駅
                </label>
                <button
                  type="button"
                  onClick={locate}
                  disabled={locating}
                  aria-label="現在地から一番近い駅を出発駅にして探す"
                  className="cursor-pointer rounded border border-gray-300 px-2.5 py-1.5 text-xs text-gray-700 hover:bg-gray-100 disabled:cursor-wait disabled:opacity-50 sm:px-1.5 sm:py-0"
                >
                  {locating ? "取得中…" : "現在地から"}
                </button>
              </span>
              <StationInput
                id="station-input"
                value={station}
                onChange={(value) => {
                  setStation(value);
                  setStartId(null);
                }}
                onSelect={search}
              />
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-gray-600">時間</span>
              <span className="flex items-center gap-1">
                <input
                  type="number"
                  min={1}
                  max={MAX_MINUTES}
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                  className="w-16 rounded border border-gray-400 bg-white px-2 py-1.5 text-base sm:py-1 sm:text-sm"
                />
                分以内
              </span>
            </label>
            <button
              type="submit"
              className="cursor-pointer rounded bg-gray-200 px-3 py-2.5 hover:bg-gray-300 sm:px-2 sm:py-1.5"
            >
              行ける駅を探す
            </button>

            <details className="basis-full text-xs">
              <summary className="cursor-pointer py-1.5 text-gray-600 sm:py-0">条件を変える</summary>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                <label className="flex items-center gap-1">
                  乗り換え1回
                  <select
                    value={transferMinutes}
                    onChange={(e) => setTransferMinutes(Number(e.target.value))}
                    className="rounded border border-gray-400 bg-white p-1 text-base sm:p-0.5 sm:text-xs"
                  >
                    {TRANSFER_CHOICES.map((m) => (
                      <option key={m} value={m}>
                        {m}分
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-1">
                  路線
                  <select
                    value={lineFilter}
                    onChange={(e) => setLineFilter(e.target.value as LineFilter)}
                    className="rounded border border-gray-400 bg-white p-1 text-base sm:p-0.5 sm:text-xs"
                  >
                    {Object.entries(LINE_FILTERS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </details>
          </form>

          {/* 読み上げソフトに、現在地の駅と検索結果の件数を伝える */}
          <div role="status">
            {notice && <p className="mt-2 text-xs text-gray-700">{notice}</p>}
            {result && <p className="sr-only">行ける駅は{result.markers.length}駅です</p>}
          </div>

          {error && (
            <p role="alert" className="mt-2 text-red-600">
              {error}
            </p>
          )}

          {choices && (
            <div className="mt-2">
              <p role="alert">{choices.message}</p>
              <ul className="mt-1 flex flex-col gap-1">
                {choices.ids.map((id) => (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => search(id)}
                      className="w-full cursor-pointer rounded border border-gray-300 px-2 py-2 text-left hover:bg-gray-100 sm:py-1"
                    >
                      {stationLabel(stations[id].name, stationLines[id])}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result && (
            <details open id="results" className="mt-2">
              <summary className="cursor-pointer font-bold">
                到達可能駅（{result.markers.length}駅）
              </summary>
              <p className="mt-1 text-xs text-gray-600">
                出発: {result.startLabel}・{result.minutes}分以内
                {result.lineFilter !== "all" && `・${LINE_FILTERS[result.lineFilter]}`}
              </p>
              {result.markers.length > 0 ? (
                <>
                  <p className="mt-1 text-xs text-gray-600">駅を選ぶと経路を表示します</p>
                  <ResultList
                    markers={result.markers}
                    selectedId={selectedStation}
                    onToggle={toggleStation}
                    route={selectedRoute}
                    transferMinutes={result.transferMinutes}
                  />
                </>
              ) : (
                <p className="mt-1">
                  この条件で行ける駅はありません。時間を長くするか、「条件を変える」で路線の条件を変えてみてください。
                </p>
              )}
            </details>
          )}

          <p className="mt-2 text-[11px] leading-snug text-gray-600">
            {Object.values(STATION_KINDS).map(({ label, color }) => (
              <span key={label} className="mr-2">
                <span aria-hidden style={{ color }}>
                  ●
                </span>{" "}
                {label}
              </span>
            ))}
            <br />
            所要時間は、駅間の距離と路線ごとの平均的な速さから推定した目安です（乗り換え1回につき
            {result?.transferMinutes ?? transferMinutes}
            分を加算・電車を待つ時間は含みません・新幹線と有料の特急は使いません）。
            <br />
            出典：{dataSource}、駅の読み仮名は Wikidata
          </p>
        </div>
      </div>

      <TrainMap
        startId={result?.startId ?? null}
        markers={result?.markers ?? NO_MARKERS}
        selectedId={selectedStation}
        onSelect={setSelectedStation}
        route={selectedRoute}
      />
    </main>
  );
}
