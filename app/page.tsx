"use client";


import edges from "../data/stations.json";
import stationLocations from "../data/stationLocations.json";
import { getReachableStations } from "../lib/search";
import dynamic from "next/dynamic";
import { useState } from "react";


const Map = dynamic(() => import("../components/Map"), { ssr: false });

type StationMarker = {
  name: string;
  time: number;
  position: [number, number];
};


export default function Home() {
  const [station, setStation] = useState("");
  const [position, setPosition] = useState<[number, number] | null>(null);
  const [reachableStations, setReachableStations] = useState<Record<string, number>>({});
  const [stationMarkers, setStationMarkers] = useState<StationMarker[]>([]);

  const searchStation = async () => {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${station}&format=json`
    );
    const data = await res.json();

    if (data.length > 0) {
      const lat = parseFloat(data[0].lat);
      const lon = parseFloat(data[0].lon);

      setPosition([lat, lon]);
    } else {
      alert("駅が見つかりません");
    }
  };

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
              const result = getReachableStations(edges, station, 10);
              setReachableStations(result);

              const markers = Object.entries(result)
                .map(([name, time]) => {
                  const pos = stationLocations[name as keyof typeof stationLocations];

                  if (!pos) return null;

                  return {
                    name,
                    time,
                    position: pos as [number, number],
                  };
                })
                .filter((item): item is StationMarker => item !== null);

              setStationMarkers(markers);

              console.log(result);
              console.log(markers);
            }}
            >
          10分で行ける駅
        </button>
        <div
        style={{
          marginTop: "10px",
          color: "black",
          fontSize: "14px",
        }}
      >
        <strong>到達可能駅</strong>

        <ul style={{ paddingLeft: "18px", marginTop: "5px" }}>
          {Object.entries(reachableStations).map(([name, time]) => (
            <li key={name}>
              {name}：{time}分
            </li>
          ))}
        </ul>
      </div>
      </div>
      
      <Map position={position} stationMarkers={stationMarkers}/>
    </main>
  );
}
