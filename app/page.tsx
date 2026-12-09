"use client";

import dynamic from "next/dynamic";
import { useMemo, useState, type FormEvent, type KeyboardEvent } from "react";
import railway from "../data/railway.json";
import stationKana from "../data/station-kana.json";
import { getReachableStations, type Edge, type Through } from "../lib/search";
import {
  findStationIds,
  linesByStation,
  stationLabel,
  suggestStationIds,
  type Station,
  type StationMarker,
} from "../lib/stations";

const Map = dynamic(() => import("../components/Map"), { ssr: false });

const MAX_MINUTES = 180;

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
  // 同じ名前の駅が複数あるときの候補（駅ID）
  const [candidates, setCandidates] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  // 入力候補から選んだ駅ID（入力を書き換えたら解除する）
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const suggestions = useMemo(() => suggestStationIds(stations, station, stationKana), [station]);
  const suggestionsOpen = showSuggestions && suggestions.length > 0;

  // 前回の検索結果を消す（エラー時に古い結果が残らないようにする）
  function clearResults() {
    setStationMarkers([]);
    setPosition(null);
    setStartLabel(null);
  }

  function showError(message: string) {
    clearResults();
    setCandidates([]);
    setError(message);
  }

  function search(startId: string) {
    const maxMinutes = parseMinutes(minutes);
    if (maxMinutes === null) {
      showError(`時間は 1〜${MAX_MINUTES} 分で指定してください`);
      return;
    }

    const result = getReachableStations(edges, startId, maxMinutes, throughs);
    const markers: StationMarker[] = Object.entries(result)
      .map(([id, time]) => ({
        id,
        name: stations[id].name,
        time: Math.round(time),
        position: stations[id].position,
        kind: stations[id].kind,
      }))
      .sort((a, b) => a.time - b.time);

    setStationMarkers(markers);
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

  return (
    <main className="relative h-dvh w-full">
      {/* スマホでは左上のズームボタンを避けて上に、PC では右上に置く（右下の地図の出典表示を隠さない） */}
      <div className="absolute top-2 right-2 left-14 z-[1000] rounded-lg bg-white p-2.5 text-sm text-black shadow-md sm:top-2.5 sm:right-2.5 sm:left-auto sm:w-64">
        <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-2">
          <div className="relative flex min-w-0 flex-1 flex-col gap-1 sm:basis-full">
            <label htmlFor="station-input" className="text-xs text-gray-600">
              出発駅
            </label>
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
                className="absolute top-full right-0 left-0 z-10 mt-0.5 max-h-60 overflow-y-auto rounded border border-gray-300 bg-white shadow-md"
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
        </form>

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
          <details open className="mt-2">
            <summary className="cursor-pointer font-bold">
              到達可能駅（{stationMarkers.length}駅）
            </summary>
            <p className="mt-1 text-xs text-gray-600">出発: {startLabel}</p>
            <ul className="mt-1 max-h-[30vh] list-disc overflow-y-auto pl-5 sm:max-h-[50vh]">
              {stationMarkers.map((marker) => (
                <li key={marker.id}>
                  {marker.name}：約{marker.time}分
                </li>
              ))}
            </ul>
          </details>
        )}

        <p className="mt-2 text-[11px] leading-snug text-gray-600">
          <span className="text-green-600">●</span> JR <span className="text-blue-600">●</span>{" "}
          JR以外 <span className="text-red-600">●</span> 両方
          <br />
          所要時間は駅間の距離から推定した目安です（各駅停車相当・乗り換え1回につき5分を加算（直通運転は除く）・新幹線は除外）。
          <br />
          出典：国土数値情報（鉄道データ）（国土交通省）を加工して作成、駅の読み仮名は Wikidata
        </p>
      </div>

      <Map position={position} stationMarkers={stationMarkers} />
    </main>
  );
}
