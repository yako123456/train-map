"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState, type FormEvent, type KeyboardEvent } from "react";
import railway from "../data/railway.json";
import stationKana from "../data/station-kana.json";
import {
  getReachableRoutes,
  TRANSFER_MINUTES,
  type Edge,
  type Reached,
  type Through,
} from "../lib/search";
import { countTransfers, summarizeRoute } from "../lib/route";
import { filterEdges, LINE_FILTERS, type LineFilter } from "../lib/lines";
import { nearestStation } from "../lib/geo";
import {
  findStationIds,
  linesByStation,
  stationLabel,
  suggestStationIds,
  type Station,
  type StationMarker,
} from "../lib/stations";

const Map = dynamic(() => import("../components/Map"), { ssr: false });

// 経路の区間ごとの線の色（components/Map.tsx の ROUTE_COLORS と同じ）。
// Map は地図ライブラリをブラウザでだけ読み込むため、ここでは値を直接持つ
const ROUTE_COLORS = ["#f59e0b", "#7c3aed", "#0891b2", "#db2777", "#65a30d"];

const MAX_MINUTES = 180;

// 乗り換え 1 回ごとに足す時間の選択肢（分）
const TRANSFER_CHOICES = [3, 5, 10];

// 現在地から一番近い駅がこれより遠ければ、対象の範囲外とみなす（メートル）
const FAR_FROM_STATION_METERS = 5000;

// JSON の型は position が number[] になるため、[緯度, 経度] の型として扱い直す
const stations = railway.stations as unknown as Record<string, Station>;
const edges: Edge[] = railway.edges;
const throughs = railway.throughs as Through[];
const stationLines = linesByStation(edges);

// 入力された時間（分）を数値にする。範囲外・数値でない場合は null
function parseMinutes(value: string): number | null {
  if (value.trim() === "") return null;
  const minutes = Number(value);
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > MAX_MINUTES) return null;
  return minutes;
}

export default function Home() {
  const [station, setStation] = useState("");
  const [minutes, setMinutes] = useState("10");
  const [position, setPosition] = useState<[number, number] | null>(null);
  const [stationMarkers, setStationMarkers] = useState<StationMarker[]>([]);
  const [startLabel, setStartLabel] = useState<string | null>(null);
  const [startId, setStartId] = useState<string | null>(null);
  // 行ける駅ごとの経路と、一覧・地図で選んだ駅
  const [routes, setRoutes] = useState<Record<string, Reached>>({});
  const [selectedStation, setSelectedStation] = useState<string | null>(null);
  // 同じ名前の駅が複数あるときの候補（駅ID）
  const [candidates, setCandidates] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  // 入力候補から選んだ駅ID（入力を書き換えたら解除する）
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  // 検索条件: 乗り換え時間と路線の絞り込み
  const [transferMinutes, setTransferMinutes] = useState(TRANSFER_MINUTES);
  const [lineFilter, setLineFilter] = useState<LineFilter>("all");
  // 表示中の結果を出したときの乗り換え時間（条件を変えても、結果の説明は検索したときの値にする）
  const [usedTransferMinutes, setUsedTransferMinutes] = useState(TRANSFER_MINUTES);
  // スマホで地図を広く見るために、パネルを閉じられるようにする
  const [panelOpen, setPanelOpen] = useState(true);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const suggestions = useMemo(() => suggestStationIds(stations, station, stationKana), [station]);
  const suggestionsOpen = showSuggestions && suggestions.length > 0;

  // 前回の検索結果を消す（エラー時に古い結果が残らないようにする）
  function clearResults() {
    setStationMarkers([]);
    setPosition(null);
    setStartLabel(null);
    setStartId(null);
    setRoutes({});
    setSelectedStation(null);
  }

  function showError(message: string) {
    clearResults();
    setCandidates([]);
    setNotice(null);
    setError(message);
  }

  function search(startId: string) {
    const maxMinutes = parseMinutes(minutes);
    if (maxMinutes === null) {
      showError(`時間は 1〜${MAX_MINUTES} 分で指定してください`);
      return;
    }

    const usableEdges = filterEdges(edges, lineFilter);
    const result = getReachableRoutes(usableEdges, startId, maxMinutes, throughs, transferMinutes);
    // 出発駅そのものは一覧・地図の到達可能駅に含めない
    const markers: StationMarker[] = Object.entries(result)
      .filter(([id]) => id !== startId)
      .map(([id, r]) => ({
        id,
        name: stations[id].name,
        time: Math.round(r.time),
        transfers: countTransfers(r.steps),
        position: stations[id].position,
        kind: stations[id].kind,
      }))
      .sort((a, b) => a.time - b.time);

    setStationMarkers(markers);
    setRoutes(result);
    setUsedTransferMinutes(transferMinutes);
    setNotice(null);
    setStartId(startId);
    setSelectedStation(null);
    setPosition(stations[startId].position);
    // 同じ名前の駅があるときだけ、路線名を添えて区別する
    const startName = stations[startId].name;
    const hasSameName = findStationIds(stations, startName).length > 1;
    setStartLabel(hasSameName ? stationLabel(startName, stationLines[startId]) : startName);
    setCandidates([]);
    setError(null);
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (parseMinutes(minutes) === null) {
      showError(`時間は 1〜${MAX_MINUTES} 分で指定してください`);
      return;
    }

    setShowSuggestions(false);
    if (selectedId !== null) {
      search(selectedId);
      return;
    }

    const ids = findStationIds(stations, station);
    if (ids.length === 0) {
      showError(station.trim() === "" ? "駅名を入力してください" : "駅が見つかりません");
      return;
    }
    if (ids.length > 1) {
      clearResults();
      setError(null);
      setCandidates(ids);
      return;
    }
    search(ids[0]);
  }

  // 現在地から一番近い駅を出発駅にして検索する（位置情報はブラウザの中だけで使い、外部には送らない）
  function locate() {
    if (!("geolocation" in navigator)) {
      showError("このブラウザでは現在地を取得できません");
      return;
    }
    if (parseMinutes(minutes) === null) {
      showError(`時間は 1〜${MAX_MINUTES} 分で指定してください`);
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const nearest = nearestStation(stations, [pos.coords.latitude, pos.coords.longitude]);
        if (!nearest || nearest.meters > FAR_FROM_STATION_METERS) {
          showError("近くに対象の駅がありません（首都圏の駅のみ対応しています）");
          return;
        }
        setStation(stations[nearest.id].name);
        setSelectedId(nearest.id);
        setShowSuggestions(false);
        search(nearest.id);
        // 検索でお知らせが消えるので、お知らせは検索の後に出す
        setNotice(
          `現在地から一番近い駅: ${stations[nearest.id].name}（約${(nearest.meters / 1000).toFixed(1)}km）`,
        );
      },
      () => {
        setLocating(false);
        showError("現在地を取得できませんでした（位置情報の利用が許可されているか確認してください）");
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  }

  // 候補を選んだら入力欄に反映し、そのまま検索する
  function selectSuggestion(id: string) {
    setStation(stations[id].name);
    setSelectedId(id);
    setShowSuggestions(false);
    setActiveIndex(-1);
    search(id);
  }

  function handleStationKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    // 日本語入力の変換確定中の Enter などは無視する
    if (e.nativeEvent.isComposing || !suggestionsOpen) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % suggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
    } else if (e.key === "Enter" && activeIndex >= 0) {
      e.preventDefault();
      selectSuggestion(suggestions[activeIndex]);
    } else if (e.key === "Escape") {
      setShowSuggestions(false);
      setActiveIndex(-1);
    }
  }

  // 選んだ駅までの経路（区間の一覧と、地図に引く線）
  const selectedRoute = useMemo(
    () =>
      selectedStation && startId && routes[selectedStation]
        ? summarizeRoute(startId, routes[selectedStation].steps)
        : [],
    [selectedStation, startId, routes],
  );
  const routeLines = useMemo(
    () =>
      selectedRoute.map((seg, i) => ({
        positions: seg.stations.map((id) => stations[id].position),
        color: ROUTE_COLORS[i % ROUTE_COLORS.length],
      })),
    [selectedRoute],
  );
  const transferPoints = selectedRoute.slice(1).map((seg) => stations[seg.from].position);

  // 地図で駅を選んだときも、一覧のその駅が見えるようにスクロールする
  useEffect(() => {
    if (selectedStation === null) return;
    document
      .getElementById(`station-item-${selectedStation}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [selectedStation]);

  function toggleStation(id: string) {
    setSelectedStation((current) => (current === id ? null : id));
  }

  return (
    <main className="relative h-dvh w-full">
      {/* スマホでは左上のズームボタンを避けて上に、PC では右上に置く（右下の地図の出典表示を隠さない） */}
      <div
        data-search-panel
        className="absolute top-2 right-2 left-14 z-[1000] flex max-h-[60dvh] flex-col rounded-lg bg-white text-sm text-black shadow-md sm:top-2.5 sm:right-2.5 sm:left-auto sm:max-h-[calc(100dvh-2.5rem)] sm:w-72"
      >
        <div className="flex items-center justify-between gap-2 border-b border-gray-200 px-2.5 py-1.5">
          <h1 className="font-bold">電車で行ける駅マップ</h1>
          <button
            type="button"
            onClick={() => setPanelOpen((v) => !v)}
            aria-expanded={panelOpen}
            aria-controls="search-panel-body"
            className="cursor-pointer rounded px-2 py-0.5 text-xs text-gray-600 hover:bg-gray-100"
          >
            {panelOpen ? "閉じる" : "開く"}
          </button>
        </div>

        <div id="search-panel-body" hidden={!panelOpen} className="overflow-y-auto p-2.5">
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
                  className="cursor-pointer rounded border border-gray-300 px-1.5 text-xs text-gray-700 hover:bg-gray-100 disabled:cursor-wait disabled:opacity-50"
                >
                  {locating ? "取得中…" : "現在地から"}
                </button>
              </span>
              <input
                id="station-input"
                type="text"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={suggestionsOpen}
                aria-controls="station-suggestions"
                aria-activedescendant={
                  suggestionsOpen && activeIndex >= 0 ? `station-option-${activeIndex}` : undefined
                }
                autoComplete="off"
                placeholder="駅名を入力（例: 東京）"
                value={station}
                onChange={(e) => {
                  setStation(e.target.value);
                  setSelectedId(null);
                  setShowSuggestions(true);
                  setActiveIndex(-1);
                }}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setShowSuggestions(false)}
                onKeyDown={handleStationKeyDown}
                className="w-full rounded border border-gray-400 bg-white p-1 text-black"
              />
              {suggestionsOpen && (
                <ul
                  id="station-suggestions"
                  role="listbox"
                  className="max-h-60 overflow-y-auto rounded border border-gray-300 bg-white shadow-md"
                >
                  {suggestions.map((id, i) => (
                    <li
                      key={id}
                      id={`station-option-${i}`}
                      role="option"
                      aria-selected={i === activeIndex}
                      // blur より先に選択させるため、mousedown で入力欄のフォーカスを保つ
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => selectSuggestion(id)}
                      onMouseEnter={() => setActiveIndex(i)}
                      className={`cursor-pointer px-2 py-1 ${i === activeIndex ? "bg-gray-100" : ""}`}
                    >
                      {stations[id].name}
                      <span className="ml-1 text-xs text-gray-500">
                        {(stationLines[id] ?? []).slice(0, 2).join("・")}
                        {(stationLines[id]?.length ?? 0) > 2 ? " ほか" : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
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
                  className="w-16 rounded border border-gray-400 bg-white p-1 text-black"
                />
                分以内
              </span>
            </label>
            <button
              type="submit"
              className="cursor-pointer rounded bg-gray-200 px-2 py-1.5 hover:bg-gray-300"
            >
              行ける駅を探す
            </button>

            <details className="basis-full text-xs">
              <summary className="cursor-pointer text-gray-600">条件を変える</summary>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                <label className="flex items-center gap-1">
                  乗り換え1回
                  <select
                    value={transferMinutes}
                    onChange={(e) => setTransferMinutes(Number(e.target.value))}
                    className="rounded border border-gray-400 bg-white p-0.5"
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
                    className="rounded border border-gray-400 bg-white p-0.5"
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

          {notice && (
            <p role="status" className="mt-2 text-xs text-gray-700">
              {notice}
            </p>
          )}

          {error && (
            <p role="alert" className="mt-2 text-red-600">
              {error}
            </p>
          )}

          {candidates.length > 0 && (
            <div className="mt-2">
              <p>同じ名前の駅が複数あります。出発駅を選んでください。</p>
              <ul className="mt-1 flex flex-col gap-1">
                {candidates.map((id) => (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => search(id)}
                      className="w-full cursor-pointer rounded border border-gray-300 px-2 py-1 text-left hover:bg-gray-100"
                    >
                      {stationLabel(stations[id].name, stationLines[id])}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {startLabel && (
            <details open id="results" className="mt-2">
              <summary className="cursor-pointer font-bold">
                到達可能駅（{stationMarkers.length}駅）
              </summary>
              <p className="mt-1 text-xs text-gray-600">出発: {startLabel}</p>
              <p className="mt-1 text-xs text-gray-500">駅を選ぶと経路を表示します</p>
              <ul className="mt-1">
                {stationMarkers.map((marker) => {
                  const selected = marker.id === selectedStation;
                  return (
                    <li key={marker.id} id={`station-item-${marker.id}`}>
                      <button
                        type="button"
                        aria-expanded={selected}
                        onClick={() => toggleStation(marker.id)}
                        className={`flex w-full cursor-pointer items-baseline justify-between gap-2 rounded px-1 py-0.5 text-left hover:bg-gray-100 ${selected ? "bg-gray-100 font-bold" : ""}`}
                      >
                        <span>{marker.name}</span>
                        <span className="shrink-0 text-xs text-gray-600">
                          約{marker.time}分
                          {marker.transfers > 0 && `・乗換${marker.transfers}回`}
                        </span>
                      </button>
                      {selected && (
                        <ol className="mt-0.5 mb-1.5 ml-1 border-l-2 border-gray-300 pl-2 text-xs">
                          {selectedRoute.map((seg, i) => (
                            <li key={i} className="py-0.5">
                              {i > 0 && (
                                <p className="text-gray-600">
                                  {seg.through
                                    ? `${stations[seg.from].name}から直通運転`
                                    : `${stations[seg.from].name}で乗り換え（${seg.line === selectedRoute[i - 1].line ? "折り返し・" : ""}+${usedTransferMinutes}分）`}
                                </p>
                              )}
                              <p>
                                <span
                                  className="mr-1 inline-block h-2 w-2 rounded-full"
                                  style={{ backgroundColor: ROUTE_COLORS[i % ROUTE_COLORS.length] }}
                                />
                                {seg.line}
                              </p>
                              <p className="text-gray-600">
                                {stations[seg.from].name} → {stations[seg.to].name}（{seg.stops}駅）
                              </p>
                            </li>
                          ))}
                        </ol>
                      )}
                    </li>
                  );
                })}
              </ul>
            </details>
          )}

          <p className="mt-2 text-[11px] leading-snug text-gray-600">
            <span className="text-green-600">●</span> JR <span className="text-blue-600">●</span>{" "}
            JR以外 <span className="text-red-600">●</span> 両方
            <br />
            所要時間は駅間の距離から推定した目安です（各駅停車相当・乗り換え1回につき
            {startId ? usedTransferMinutes : transferMinutes}
            分を加算（直通運転は除く）・新幹線は除外）。
            <br />
            出典：国土数値情報（鉄道データ）2024年版（国土交通省）を加工して作成、駅の読み仮名は Wikidata
          </p>
        </div>
      </div>

      <Map
        position={position}
        startName={startId ? stations[startId].name : null}
        stationMarkers={stationMarkers}
        selectedId={selectedStation}
        onSelect={setSelectedStation}
        route={routeLines}
        transferPoints={transferPoints}
      />
    </main>
  );
}
