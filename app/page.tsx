"use client";


import railway from "../data/railway.json";
import { getReachableStations, type Edge, type Through } from "../lib/search";
import dynamic from "next/dynamic";
import { useState } from "react";


const Map = dynamic(() => import("../components/Map"), { ssr: false });

type StationKind = "jr" | "other" | "both";

type StationMarker = {
  id: string;
  name: string;
  time: number;
  position: [number, number];
  kind: StationKind;
};

type Station = { name: string; position: [number, number]; kind: StationKind };

const MAX_MINUTES = 180;

// JSON の型は position が number[] になるため、[緯度, 経度] の型として扱い直す
const stations = railway.stations as unknown as Record<string, Station>;
const edges: Edge[] = railway.edges;
const throughs = railway.throughs as Through[];

// 入力された駅名から駅IDを探す（末尾の「駅」は無視する）
function findStationId(input: string): string | undefined {
  const name = input.trim().replace(/駅$/, "");
  return Object.keys(stations).find((id) => stations[id].name === name);
}


export default function Home() {
  const [station, setStation] = useState("");
  const [minutes, setMinutes] = useState(10);
  const [position, setPosition] = useState<[number, number] | null>(null);
  const [stationMarkers, setStationMarkers] = useState<StationMarker[]>([]);

  return (
    <main style={{ height: "100vh", width: "100%" }}>
      <div
        style={{
          position: "absolute",
          top: 10,
          right: 10,
          zIndex: 1000,
          background: "white",
          padding: "10px",
          borderRadius: "8px",
        }}>
        <input
          type="text"
          placeholder="駅名を入力"
          value={station}
          onChange={(e) => setStation(e.target.value)}
          style={{
            color: "black",
            backgroundColor: "white",
            border: "1px solid gray",
            padding: "4px",
          }}
        />
        <label style={{ display: "block", marginTop: "8px", color: "black", fontSize: "14px" }}>
          <input
            type="number"
            min={1}
            max={MAX_MINUTES}
            value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value))}
            style={{
              width: "64px",
              color: "black",
              backgroundColor: "white",
              border: "1px solid gray",
              padding: "4px",
              marginRight: "4px",
            }}
          />
          分以内
        </label>
        <button
            style={{
                display: "block",
                marginTop: "8px",
                color: "black",
                backgroundColor: "lightgray",
                padding: "5px",
                cursor: "pointer",
            }}
            onClick={() => {
              const startId = findStationId(station);
              if (!startId) {
                alert("駅が見つかりません");
                return;
              }

              if (!Number.isFinite(minutes) || minutes < 1 || minutes > MAX_MINUTES) {
                alert(`時間は 1〜${MAX_MINUTES} 分で指定してください`);
                return;
              }

              const result = getReachableStations(edges, startId, minutes, throughs);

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
            }}
            >
          行ける駅を探す
        </button>
        <div
        style={{
          marginTop: "10px",
          color: "black",
          fontSize: "14px",
        }}
      >
        <strong>到達可能駅</strong>

        <ul
          style={{
            paddingLeft: "18px",
            marginTop: "5px",
            maxHeight: "50vh",
            overflowY: "auto",
          }}
        >
          {stationMarkers.map((marker) => (
            <li key={marker.id}>
              {marker.name}：約{marker.time}分
            </li>
          ))}
        </ul>

        <p style={{ marginTop: "8px", fontSize: "11px", color: "#555", maxWidth: "220px" }}>
          <span style={{ color: "#16a34a" }}>●</span> JR
          <span style={{ color: "#2563eb" }}>●</span> JR以外
          <span style={{ color: "#dc2626" }}>●</span> 両方
          <br />
          所要時間は駅間の距離から推定した目安です（各駅停車相当・乗り換え1回につき5分を加算（直通運転は除く）・新幹線は除外）。
          <br />
          出典：国土数値情報（鉄道データ）（国土交通省）を加工して作成
        </p>
      </div>
      </div>

      <Map position={position} stationMarkers={stationMarkers}/>
    </main>
  );
}
