'use client';

import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import { MAPTILER_ATTRIBUTION, MAPTILER_KEY, MAPTILER_TILE_URL } from '@/lib/map-tiles';

interface Props {
  latitude: number | null;
  longitude: number | null;
  onChange: (lat: number, lng: number) => void;
  /** GPS's own reported accuracy in meters, when the point came from "Pakai lokasi saya sekarang". Shown as a circle, since the stall is usually somewhere inside it, not exactly at the pin. */
  accuracyMeters?: number | null;
}

const DEFAULT_CENTER: [number, number] = [-7.2575, 112.7521];

function pickerPin(): L.DivIcon {
  return L.divIcon({
    className: 'bakulanku-picker-pin',
    iconSize: [34, 34],
    iconAnchor: [17, 34],
    // Styled by classes in globals.css: the strict CSP refuses inline style attributes.
    html: `<svg class="bk-picker-pin" width="34" height="34" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path class="bk-picker-pin__body" d="M12 2C7.86 2 4.5 5.36 4.5 9.5C4.5 14.9 12 22 12 22C12 22 19.5 14.9 19.5 9.5C19.5 5.36 16.14 2 12 2Z" stroke-width="1.8"/>
      <circle class="bk-picker-pin__dot" cx="12" cy="9.5" r="3"/>
    </svg>`
  });
}

/** Interactive map picker: click anywhere on the map to set the stall coordinates. */
export function LocationPickerMap({ latitude, longitude, onChange, accuracyMeters }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const accuracyCircleRef = useRef<L.Circle | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current || !MAPTILER_KEY) return;

    const hasCoords = latitude !== null && longitude !== null;
    const map = L.map(el, {
      center: hasCoords ? [latitude, longitude] : DEFAULT_CENTER,
      zoom: hasCoords ? 18 : 6,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    L.tileLayer(MAPTILER_TILE_URL, { attribution: MAPTILER_ATTRIBUTION, maxZoom: 19 }).addTo(map);

    map.on('click', (event: L.LeafletMouseEvent) => {
      const lat = Number(event.latlng.lat.toFixed(6));
      const lng = Number(event.latlng.lng.toFixed(6));
      onChangeRef.current(lat, lng);
    });

    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(el);
    const sizeTimer = window.setTimeout(() => map.invalidateSize(), 120);

    return () => {
      window.clearTimeout(sizeTimer);
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      accuracyCircleRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (latitude !== null && longitude !== null) {
      if (!markerRef.current) {
        markerRef.current = L.marker([latitude, longitude], { icon: pickerPin(), draggable: true }).addTo(map);
        markerRef.current.on('dragend', () => {
          const pos = markerRef.current?.getLatLng();
          if (pos) onChangeRef.current(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
        });
      } else {
        markerRef.current.setLatLng([latitude, longitude]);
      }
      map.setView([latitude, longitude], Math.max(map.getZoom(), 18), { animate: true });
    } else if (markerRef.current) {
      markerRef.current.remove();
      markerRef.current = null;
    }

    if (accuracyMeters && latitude !== null && longitude !== null) {
      if (!accuracyCircleRef.current) {
        accuracyCircleRef.current = L.circle([latitude, longitude], {
          radius: accuracyMeters,
          className: 'bk-picker-accuracy',
        }).addTo(map);
      } else {
        accuracyCircleRef.current.setLatLng([latitude, longitude]).setRadius(accuracyMeters);
      }
    } else if (accuracyCircleRef.current) {
      accuracyCircleRef.current.remove();
      accuracyCircleRef.current = null;
    }
  }, [latitude, longitude, accuracyMeters]);

  if (!MAPTILER_KEY) {
    return (
      <div className="flex h-64 w-full items-center justify-center rounded-xl border bg-surface p-6 text-center text-sm text-muted-foreground sm:h-72" role="status">
        Peta sedang tidak bisa dimuat. Anda tetap bisa lanjut tanpa menandai titik lapak.
      </div>
    );
  }

  return (
    <div className="relative h-64 w-full overflow-hidden rounded-xl border bg-surface sm:h-72">
      <div ref={containerRef} className="z-0 h-full w-full" aria-label="Peta pilih titik lokasi lapak" />
      <p className="pointer-events-none absolute bottom-2 left-2 z-[400] rounded-lg border border-border bg-card/90 px-2.5 py-1 text-[11px] font-medium text-foreground shadow-xs backdrop-blur-xs">
        Ketuk peta atau geser pin untuk menentukan titik lapak
      </p>
    </div>
  );
}
