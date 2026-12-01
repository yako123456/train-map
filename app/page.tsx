"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import railway from "../data/railway.json";
import RouteView from "../components/RouteView";
import type { MapMarker, MapRoute, MapStart } from "../components/Map";
import { nearestStation } from "../lib/geo";
import { filterEdges, LINE_FILTERS, type LineFilter } from "../lib/lines";
import {
  meetingStations,
  timeBands,
  timeColor,
  TIME_COLORS,
  walkRadius,
  type MeetingSort,
} from "../lib/results";
import { searchStations, type Edge, type Leg, type Through } from "../lib/search";
import {
  MAX_MINUTES,
  parseMinutes,
  parseQuery,
  serializeQuery,
  TRANSFER_CHOICES,
  type Query,
  type TransferMinutes,
} from "../lib/share";
import {
  findStationIds,
  KIND_COLORS,
  KIND_LABELS,
  linesByStation,
  stationLabel,
  type Station,
} from "../lib/stations";

const TrainMap = dynamic(() => import("../components/Map"), { ssr: false });

// JSON の型は position が number[] になるため、[緯度, 経度] の型として扱い直す
const stations = railway.stations as unknown as Record<string, Station>;
const edges: Edge[] = railway.edges;
const throughs = railway.throughs as Through[];
const stationLines = linesByStation(edges);
// 入力候補に出す駅名（重複なし・五十音順に近い並び）
const stationNames = [...new Set(Object.values(stations).map((s) => s.name))].sort((a, b) =>
  a.localeCompare(b, "ja")
);

// 現在地から最寄り駅がこれより遠いときは、データの範囲外として知らせる（メートル）
const FAR_FROM_STATION_METERS = 5000;

type Slot = "a" | "b";
const SLOT_LABELS: Record<Slot, string> = { a: "A", b: "B" };
// 経路の線の色（出発駅 A / B）
const ROUTE_COLORS: Record<Slot, string> = { a: "#111827", b: "#7c3aed" };

type ResultItem = { id: string; a: number; b: number | null; time: number };

// 同じ名前の駅があるときだけ、路線名を添えて区別する
function displayName(id: string): string {
  const name = stations[id].name;
  return findStationIds(stations, name).length > 1 ? stationLabel(name, stationLines[id]) : name;
}

const stationName = (id: string) => stations[id].name;

function routePositions(legs: Leg[]): [number, number][] {
  const ids = legs.flatMap((leg, i) => (i === 0 ? leg.stations : leg.stations.slice(1)));
  return ids.map((id) => stations[id].position);
}

export default function Home() {
  const [meeting, setMeeting] = useState(false);
  const [inputs, setInputs] = useState<Record<Slot, string>>({ a: "", b: "" });
  // 候補から選んだ・現在地から決めた駅ID（入力欄を書き換えたら消す）
  const [resolved, setResolved] = useState<Record<Slot, string | null>>({ a: null, b: null });
  const [minutes, setMinutes] = useState("10");
  const [transfer, setTransfer] = useState<TransferMinutes>(5);
  const [lines, setLines] = useState<LineFilter>("all");

  const [query, setQuery] = useState<Query | null>(null);
  // 同じ名前の駅が複数あるときの候補（駅ID）
  const [candidates, setCandidates] = useState<{ slot: Slot; ids: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [locating, setLocating] = useState<Slot | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // 一覧から駅を選んだ回数（地図を経路に合わせて拡大するきっかけ）
  const [zoomToRouteKey, setZoomToRouteKey] = useState(0);

  const [colorMode, setColorMode] = useState<"kind" | "time">("kind");
  const [showArea, setShowArea] = useState(false);
  const [sort, setSort] = useState<MeetingSort>("max");
  const [panelOpen, setPanelOpen] = useState(true);

  // URL に検索条件があれば、その条件で検索する（共有されたリンクを開いたとき）
  useEffect(() => {
    const shared = parseQuery(window.location.search, (id) => Object.hasOwn(stations, id));
    if (!shared) return;
    /* eslint-disable react-hooks/set-state-in-effect -- URL はブラウザでしか読めないため、表示後に 1 回だけ反映する */
    setInputs({ a: stations[shared.from].name, b: shared.from2 ? stations[shared.from2].name : "" });
    setResolved({ a: shared.from, b: shared.from2 });
    setMeeting(shared.from2 !== null);
    setMinutes(String(shared.minutes));
    setTransfer(shared.transfer);
    setLines(shared.lines);
    setQuery(shared);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  const results = useMemo(() => {
    if (!query) return null;
    const filtered = filterEdges(edges, query.lines);
    const options = { throughs, transferMinutes: query.transfer };
    return {
      a: searchStations(filtered, query.from, query.minutes, options),
      b: query.from2 ? searchStations(filtered, query.from2, query.minutes, options) : null,
    };
  }, [query]);

  // 一覧と地図に出す駅（出発駅は除く）
  const items: ResultItem[] = useMemo(() => {
    if (!query || !results) return [];
    if (results.b && query.from2) {
      return meetingStations(results.a.times, results.b.times, [query.from, query.from2], sort).map(
        (m) => ({ id: m.id, a: m.a, b: m.b, time: Math.max(m.a, m.b) })
      );
    }
    return Object.entries(results.a.times)
      .filter(([id]) => id !== query.from)
      .map(([id, time]) => ({ id, a: time, b: null, time }))
      .sort((x, y) => x.time - y.time || x.id.localeCompare(y.id));
  }, [query, results, sort]);

  const markers: MapMarker[] = useMemo(
    () =>
      query
        ? items.map((item) => ({
            id: item.id,
            name: displayName(item.id),
            position: stations[item.id].position,
            color:
              colorMode === "kind"
                ? KIND_COLORS[stations[item.id].kind]
                : timeColor(item.time, query.minutes),
            detail:
              item.b === null
                ? `約${Math.round(item.a)}分`
                : `A から約${Math.round(item.a)}分 / B から約${Math.round(item.b)}分`,
            walkRadius: walkRadius(query.minutes - item.time),
          }))
        : [],
    [items, colorMode, query]
  );

  const starts: MapStart[] = query
    ? (query.from2 ? [query.from, query.from2] : [query.from]).map((id, i) => ({
        id,
        name: displayName(id),
        position: stations[id].position,
        label: query.from2 ? (i === 0 ? "A" : "B") : "出発",
        walkRadius: walkRadius(query.minutes),
      }))
    : [];

  // 選んだ駅までの経路
  const selectedRoutes =
    results && selectedId
      ? (["a", "b"] as const).flatMap((slot) => {
          const result = results[slot];
          const legs = result?.route(selectedId);
          return result && legs && legs.length > 0
            ? [{ slot, legs, total: result.times[selectedId] }]
            : [];
        })
      : [];
  const mapRoutes: MapRoute[] = selectedRoutes.map((r) => ({
    positions: routePositions(r.legs),
    color: ROUTE_COLORS[r.slot],
  }));

  function runSearch(next: Query) {
    setQuery(next);
    setSelectedId(null);
    setCandidates(null);
    setError(null);
    setNotice(null);
    window.history.replaceState(null, "", `${window.location.pathname}?${serializeQuery(next)}`);
  }

  function showError(message: string) {
    setQuery(null);
    setSelectedId(null);
    setCandidates(null);
    setNotice(null);
    setError(message);
  }

  // override: 入力欄の文字ではなく、この駅IDで検索する（候補の選択・現在地・地図から）
  function submit(override: Partial<Record<Slot, string>> = {}, meetingMode = meeting) {
    const maxMinutes = parseMinutes(minutes);
    if (maxMinutes === null) {
      showError(`時間は 1〜${MAX_MINUTES} 分の整数で指定してください`);
      return;
    }

    const slots: Slot[] = meetingMode ? ["a", "b"] : ["a"];
    const ids: Partial<Record<Slot, string>> = {};
    for (const slot of slots) {
      const fixed = override[slot] ?? resolved[slot];
      if (fixed) {
        ids[slot] = fixed;
        continue;
      }
      const label = meetingMode ? `出発駅 ${SLOT_LABELS[slot]}` : "出発駅";
      const found = findStationIds(stations, inputs[slot]);
      if (found.length === 0) {
        showError(
          inputs[slot].trim() === "" ? `${label}を入力してください` : `${label}が見つかりません`
        );
        return;
      }
      if (found.length > 1) {
        setQuery(null);
        setError(null);
        setCandidates({ slot, ids: found });
        return;
      }
      ids[slot] = found[0];
    }

    if (meetingMode && ids.a === ids.b) {
      showError("出発駅 A と B には別の駅を指定してください");
      return;
    }
    runSearch({
      from: ids.a!,
      from2: meetingMode ? ids.b! : null,
      minutes: maxMinutes,
      transfer,
      lines,
    });
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    submit();
  }

  function setStation(slot: Slot, id: string) {
    setInputs((prev) => ({ ...prev, [slot]: stations[id].name }));
    setResolved((prev) => ({ ...prev, [slot]: id }));
  }

  function chooseCandidate(slot: Slot, id: string) {
    setStation(slot, id);
    submit({ [slot]: id });
  }

  // 地図のポップアップの「ここから探す」: その駅を出発駅にして 1 駅からの検索をする
  function searchFrom(id: string) {
    setStation("a", id);
    setMeeting(false);
    submit({ a: id }, false);
  }

  // 現在地から一番近い駅を出発駅にする（位置情報はブラウザの中だけで使い、外部には送らない）
  function locate(slot: Slot) {
    if (!("geolocation" in navigator)) {
      setError("このブラウザでは現在地を取得できません");
      return;
    }
    setLocating(slot);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(null);
        const nearest = nearestStation(stations, [pos.coords.latitude, pos.coords.longitude]);
        if (!nearest || nearest.meters > FAR_FROM_STATION_METERS) {
          setError("近くに対象の駅がありません（首都圏の駅のみ対応しています）");
          return;
        }
        setStation(slot, nearest.id);
        setError(null);
        // 1 駅からの検索なら、そのまま検索する（検索でお知らせが消えるので、お知らせはその後に出す）
        if (!meeting) submit({ a: nearest.id });
        setNotice(
          `現在地から一番近い駅: ${displayName(nearest.id)}（約${(nearest.meters / 1000).toFixed(1)}km）`
        );
      },
      () => {
        setLocating(null);
        setError("現在地を取得できませんでした（位置情報の利用が許可されているか確認してください）");
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
    );
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setNotice("この検索結果のリンクをコピーしました");
    } catch {
      setNotice("コピーできませんでした。アドレスバーの URL を共有してください");
    }
  }

  const stationInput = (slot: Slot) => (
    <label className="flex min-w-0 basis-full flex-col gap-1">
      <span className="text-xs text-gray-600">
        {meeting ? `出発駅 ${SLOT_LABELS[slot]}` : "出発駅"}
      </span>
      <span className="flex gap-1">
        <input
          type="text"
          list="station-names"
          placeholder="駅名を入力（例: 東京）"
          autoComplete="off"
          value={inputs[slot]}
          onChange={(e) => {
            const value = e.target.value;
            setInputs((prev) => ({ ...prev, [slot]: value }));
            setResolved((prev) => ({ ...prev, [slot]: null }));
          }}
          className="w-full min-w-0 rounded border border-gray-400 bg-white p-1 text-black"
        />
        <button
          type="button"
          onClick={() => locate(slot)}
          disabled={locating !== null}
          title="現在地から一番近い駅を入れる"
          aria-label={`現在地から一番近い駅を${meeting ? `出発駅 ${SLOT_LABELS[slot]}` : "出発駅"}にする`}
          className="shrink-0 cursor-pointer rounded border border-gray-400 px-1.5 text-xs hover:bg-gray-100 disabled:cursor-wait disabled:opacity-50"
        >
          {locating === slot ? "取得中…" : "現在地"}
        </button>
      </span>
    </label>
  );

  const roundedMax = query?.minutes ?? 0;

  return (
    <main className="relative h-dvh w-full">
      {/* スマホでは左上のズームボタンを避けて上に、PC では右上に置く（右下の地図の出典表示を隠さない） */}
      <div
        id="panel"
        className="absolute top-2 right-2 left-14 z-[1000] flex max-h-[60dvh] flex-col sm:max-h-[calc(100dvh-2.5rem)] rounded-lg bg-white text-sm text-black shadow-md sm:top-2.5 sm:right-2.5 sm:left-auto sm:w-80">
        <div className="flex items-center justify-between gap-2 border-b border-gray-200 px-2.5 py-1.5">
          <h1 className="font-bold">電車で行ける駅マップ</h1>
          <button
            type="button"
            onClick={() => setPanelOpen((v) => !v)}
            aria-expanded={panelOpen}
            aria-controls="search-panel"
            className="cursor-pointer rounded px-2 py-0.5 text-xs text-gray-600 hover:bg-gray-100"
          >
            {panelOpen ? "閉じる" : "開く"}
          </button>
        </div>

        <div id="search-panel" hidden={!panelOpen} className="overflow-y-auto p-2.5">
          <div role="group" aria-label="検索の種類" className="mb-2 flex rounded bg-gray-100 p-0.5 text-xs">
            {[
              { value: false, label: "1つの駅から" },
              { value: true, label: "2つの駅から待ち合わせ" },
            ].map((tab) => (
              <button
                key={tab.label}
                type="button"
                aria-pressed={meeting === tab.value}
                onClick={() => {
                  setMeeting(tab.value);
                  setCandidates(null);
                }}
                className={`flex-1 cursor-pointer rounded px-1 py-1 ${
                  meeting === tab.value ? "bg-white font-bold shadow-sm" : "text-gray-600"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* 入力チェックは自前で行い、日本語のメッセージを出す */}
          <form noValidate onSubmit={handleSubmit} className="flex flex-wrap items-end gap-2">
            {stationInput("a")}
            {meeting && stationInput("b")}
            <datalist id="station-names">
              {stationNames.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>

            <label className="flex flex-col gap-1">
              <span className="text-xs text-gray-600">時間</span>
              <span className="flex items-center gap-1">
                <input
                  type="number"
                  min={1}
                  max={MAX_MINUTES}
                  step={1}
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                  className="w-16 rounded border border-gray-400 bg-white p-1 text-black"
                />
                分以内
              </span>
            </label>
            <button
              type="submit"
              className="cursor-pointer rounded bg-gray-800 px-3 py-1.5 text-white hover:bg-gray-700"
            >
              {meeting ? "待ち合わせ駅を探す" : "行ける駅を探す"}
            </button>

            <details className="basis-full text-xs">
              <summary className="cursor-pointer text-gray-600">条件を変える</summary>
              <div className="mt-1 flex flex-wrap gap-3">
                <label className="flex items-center gap-1">
                  乗り換え1回
                  <select
                    value={transfer}
                    onChange={(e) => setTransfer(Number(e.target.value) as TransferMinutes)}
                    className="rounded border border-gray-400 bg-white p-0.5"
                  >
                    {TRANSFER_CHOICES.map((t) => (
                      <option key={t} value={t}>
                        {t}分
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-1">
                  路線
                  <select
                    value={lines}
                    onChange={(e) => setLines(e.target.value as LineFilter)}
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

          {error && (
            <p role="alert" className="mt-2 text-red-600">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="mt-2 text-xs text-gray-700">
              {notice}
            </p>
          )}

          {candidates && (
            <div className="mt-2">
              <p>
                同じ名前の駅が複数あります。
                {meeting ? `出発駅 ${SLOT_LABELS[candidates.slot]} ` : "出発駅"}を選んでください。
              </p>
              <ul className="mt-1 flex flex-col gap-1">
                {candidates.ids.map((id) => (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => chooseCandidate(candidates.slot, id)}
                      className="w-full cursor-pointer rounded border border-gray-300 px-2 py-1 text-left hover:bg-gray-100"
                    >
                      {stationLabel(stations[id].name, stationLines[id])}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {query && (
            <section className="mt-3 border-t border-gray-200 pt-2" aria-label="検索結果">
              <p className="text-xs text-gray-600">
                {query.from2 ? (
                  <>
                    A: {displayName(query.from)} / B: {displayName(query.from2)}
                    <br />
                    両方から{query.minutes}分以内
                  </>
                ) : (
                  <>
                    出発: {displayName(query.from)}（{query.minutes}分以内）
                  </>
                )}
                {(query.transfer !== 5 || query.lines !== "all") &&
                  `・乗り換え${query.transfer}分・${LINE_FILTERS[query.lines]}`}
              </p>

              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <label className="flex items-center gap-1">
                  色分け
                  <select
                    value={colorMode}
                    onChange={(e) => setColorMode(e.target.value as "kind" | "time")}
                    className="rounded border border-gray-400 bg-white p-0.5"
                  >
                    <option value="kind">駅の種類</option>
                    <option value="time">所要時間</option>
                  </select>
                </label>
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={showArea}
                    onChange={(e) => setShowArea(e.target.checked)}
                  />
                  徒歩圏も表示
                </label>
                {query.from2 && (
                  <label className="flex items-center gap-1">
                    並び順
                    <select
                      value={sort}
                      onChange={(e) => setSort(e.target.value as MeetingSort)}
                      className="rounded border border-gray-400 bg-white p-0.5"
                    >
                      <option value="max">公平さ（遅いほう）</option>
                      <option value="sum">合計時間</option>
                    </select>
                  </label>
                )}
                <button
                  type="button"
                  onClick={copyLink}
                  className="cursor-pointer rounded border border-gray-400 px-1.5 py-0.5 hover:bg-gray-100"
                >
                  リンクをコピー
                </button>
              </div>

              {selectedId && selectedRoutes.length > 0 && (
                <div className="mt-2 rounded border border-gray-300 bg-gray-50 p-2">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-bold">{displayName(selectedId)} までの経路</p>
                    <button
                      type="button"
                      onClick={() => setSelectedId(null)}
                      aria-label="経路の表示を閉じる"
                      className="cursor-pointer rounded px-1 text-gray-600 hover:bg-gray-200"
                    >
                      ×
                    </button>
                  </div>
                  {selectedRoutes.map((r) => (
                    <RouteView
                      key={r.slot}
                      legs={r.legs}
                      totalMinutes={r.total}
                      transferMinutes={query.transfer}
                      stationName={stationName}
                      title={query.from2 ? `${SLOT_LABELS[r.slot]} から` : "出発駅から"}
                      color={ROUTE_COLORS[r.slot]}
                    />
                  ))}
                </div>
              )}

              <details open className="mt-2">
                <summary className="cursor-pointer font-bold">
                  {query.from2 ? "待ち合わせできる駅" : "到達可能駅"}（{items.length}駅）
                </summary>
                {items.length === 0 ? (
                  <p className="mt-1 text-xs">
                    この条件で行ける駅はありません。時間を延ばすか、条件を変えてください。
                  </p>
                ) : (
                  <>
                    <p className="mt-1 text-xs text-gray-600">駅を選ぶと経路を表示します</p>
                    <ul className="mt-1 max-h-[30dvh] overflow-y-auto sm:max-h-[40vh]">
                      {items.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedId(item.id);
                              setZoomToRouteKey((k) => k + 1);
                            }}
                            aria-current={item.id === selectedId ? "true" : undefined}
                            className={`flex w-full cursor-pointer justify-between gap-2 rounded px-1 py-0.5 text-left hover:bg-gray-100 ${
                              item.id === selectedId ? "bg-yellow-100 font-bold" : ""
                            }`}
                          >
                            <span>{displayName(item.id)}</span>
                            <span className="shrink-0 tabular-nums">
                              {item.b === null
                                ? `約${Math.round(item.a)}分`
                                : `A ${Math.round(item.a)}分 / B ${Math.round(item.b)}分`}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </details>
            </section>
          )}

          <div className="mt-2 text-[11px] leading-snug text-gray-600">
            {query && colorMode === "time" ? (
              <p className="flex flex-wrap gap-x-2">
                {timeBands(roundedMax).map((limit, i) => (
                  <span key={i}>
                    <span style={{ color: TIME_COLORS[i] }}>●</span>〜{limit}分
                  </span>
                ))}
              </p>
            ) : (
              <p className="flex flex-wrap gap-x-2">
                {(Object.keys(KIND_COLORS) as (keyof typeof KIND_COLORS)[]).map((kind) => (
                  <span key={kind}>
                    <span style={{ color: KIND_COLORS[kind] }}>●</span> {KIND_LABELS[kind]}
                  </span>
                ))}
                <span>
                  <span className="start-legend" aria-hidden /> 出発駅
                </span>
              </p>
            )}
            <p className="mt-1">
              所要時間は駅間の距離から推定した目安です（各駅停車相当・待ち時間なし・乗り換え1回につき
              {query?.transfer ?? transfer}分を加算（直通運転は除く）・新幹線は除外）。徒歩圏は残り時間で歩ける範囲（分速80m・最大1km）です。
            </p>
            <p className="mt-1">出典：{railway.source}</p>
          </div>
        </div>
      </div>

      <TrainMap
        markers={markers}
        starts={starts}
        routes={mapRoutes}
        selectedId={selectedId}
        showArea={showArea}
        fitKey={query ? serializeQuery(query) : ""}
        zoomToRouteKey={zoomToRouteKey}
        onSelect={setSelectedId}
        onSearchFrom={searchFrom}
      />
    </main>
  );
}
