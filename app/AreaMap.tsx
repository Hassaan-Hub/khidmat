"use client";
import { useEffect, useRef } from "react";
import { centres } from "../lib/boardAreas";
import "leaflet/dist/leaflet.css";

export default function AreaMap({
  areas,
  select,
}: {
  areas: string[];
  select: (name: string) => void;
}) {
  const target = useRef<HTMLDivElement>(null);
  const latest = useRef(select);
  latest.current = select;
  const counts = JSON.stringify(
    areas.reduce<Record<string, number>>((result, name) => {
      if (Object.hasOwn(centres, name)) result[name] = (result[name] || 0) + 1;
      return result;
    }, {}),
  );
  useEffect(() => {
    let disposed = false;
    let map: import("leaflet").Map | undefined;
    void import("leaflet").then((L) => {
      if (disposed || !target.current) return;
      map = L.map(target.current, { scrollWheelZoom: false }).setView(
        [24.9, 67.08],
        11,
      );
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);
      const bounds = L.latLngBounds([]);
      for (const [area, total] of Object.entries(JSON.parse(counts))) {
        const point = centres[area];
        bounds.extend(point);
        L.circleMarker(point, {
          radius: 12,
          color: "white",
          weight: 3,
          fillColor: "#057450",
          fillOpacity: 1,
        })
          .addTo(map)
          .bindTooltip(area + " · " + total, {
            permanent: true,
            direction: "top",
          })
          .on("click", () => latest.current(area));
      }
      if (bounds.isValid())
        map.fitBounds(bounds, { maxZoom: 13, padding: [40, 40] });
    });
    return () => {
      disposed = true;
      map?.remove();
    };
  }, [counts]);
  return (
    <div
      ref={target}
      aria-label="Karachi area overview"
      style={{
        height: 310,
        borderRadius: 18,
        isolation: "isolate",
        marginBlock: 18,
      }}
    />
  );
}
