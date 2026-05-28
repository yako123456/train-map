"use client";

import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import { useEffect, useRef, useState } from "react";
import L from "leaflet";

type StationMarker = {
  name: string;
  time: number;
  position: [number, number];
};

export default function Map({
  position,
  stationMarkers,
}: {
  position: [number, number] | null;
  stationMarkers: StationMarker[];
}) {
  const mapRef = useRef<L.Map | null>(null);
  const [mapKey, setMapKey] = useState(0);

  useEffect(() => {
    setMapKey((k) => k + 1);
  }, [position, stationMarkers]);

  useEffect(() => {
    if (position && mapRef.current) {
      mapRef.current.setView(position, 13);
    }
  }, [position]);

  const initialCenter: [number, number] = position ?? [35.6895, 139.6917];
  const initialZoom = position ? 13 : 10;

  return (
    <div style={{ height: "100vh", width: "100vw" }}>
      <MapContainer
        key={mapKey}
        center={initialCenter}
        zoom={initialZoom}
        style={{ height: "100%", width: "100%" }}
        whenCreated={(map) => (mapRef.current = map)}
      >
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />

        {stationMarkers.map((marker) => (
          <Marker key={marker.name} position={marker.position}>
            <Popup>
              {marker.name}
              <br />
              {marker.time}分
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}