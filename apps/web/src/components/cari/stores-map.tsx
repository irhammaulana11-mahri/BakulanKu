'use client';

import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ResponseOf } from '@/lib/api';
import { MAPTILER_ATTRIBUTION, MAPTILER_KEY, MAPTILER_TILE_URL } from '@/lib/map-tiles';

type StoreItem = ResponseOf<'searchStores'>['items'][number];

interface Props {
  items: StoreItem[];
  selectedSlug?: string;
  onSelect: (slug: string) => void;
}

const DEFAULT_CENTER: [number, number] = [-7.2575, 112.7521];
const DEFAULT_ZOOM = 6;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function storeMarkerIcon(item: StoreItem, selected: boolean): L.DivIcon {
  const size = selected ? 42 : 34;
  const state = selected ? 'bk-pin--selected' : item.isOpen ? 'bk-pin--open' : '';

  // Styled by classes in globals.css: the strict CSP refuses inline style attributes.
  return L.divIcon({
    className: 'bakulanku-store-pin',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `
      <div class="bk-pin ${state}">
        <div class="bk-pin__ring">
          <img class="bk-pin__icon" src="/images/bakulanku-icon.png" alt="" />
        </div>
        <div class="bk-pin__label">${escapeHtml(item.name)}</div>
      </div>
    `,
  });
}

function userDotIcon(): L.DivIcon {
  return L.divIcon({
    className: 'bakulanku-user-dot',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    html: '<div class="bk-user-dot"><div class="bk-user-dot__core"></div></div>',
  });
}

/** Full-viewport map view with BakulanKu store pins and visitor auto-geolocation. */
export function StoresMap({ items, selectedSlug, onSelect }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const userLayerRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const [userCoords, setUserCoords] = useState<[number, number] | null>(null);
  const [locating, setLocating] = useState(false);
  const didInitialLocate = useRef(false);

  const located = useMemo(
    () => items.filter((item): item is StoreItem & { latitude: number; longitude: number } => (
      typeof item.latitude === 'number' && Number.isFinite(item.latitude)
      && typeof item.longitude === 'number' && Number.isFinite(item.longitude)
    )),
    [items],
  );

  const locateUser = useCallback((focusMap: boolean) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        setUserCoords(coords);
        if (focusMap && mapRef.current) {
          mapRef.current.setView(coords, 14, { animate: true });
        }
        setLocating(false);
      },
      () => {
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      zoomControl: false,
      scrollWheelZoom: true,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    L.tileLayer(MAPTILER_TILE_URL, { attribution: MAPTILER_ATTRIBUTION, maxZoom: 19 }).addTo(map);

    const userLayer = L.layerGroup().addTo(map);
    const layer = L.layerGroup().addTo(map);
    mapRef.current = map;
    userLayerRef.current = userLayer;
    layerRef.current = layer;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(el);
    const sizeTimer = window.setTimeout(() => map.invalidateSize(), 120);

    if (!didInitialLocate.current) {
      didInitialLocate.current = true;
      locateUser(true);
    }

    return () => {
      window.clearTimeout(sizeTimer);
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      userLayerRef.current = null;
      layerRef.current = null;
    };
  }, [locateUser]);

  useEffect(() => {
    const userLayer = userLayerRef.current;
    if (!userLayer) return;
    userLayer.clearLayers();
    if (userCoords) {
      L.marker(userCoords, { icon: userDotIcon(), title: 'Lokasi Anda' }).addTo(userLayer);
    }
  }, [userCoords]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    for (const item of located) {
      const marker = L.marker([item.latitude, item.longitude], {
        icon: storeMarkerIcon(item, item.slug === selectedSlug),
        title: item.name,
        zIndexOffset: item.slug === selectedSlug ? 500 : 0,
      });
      marker.on('click', () => {
        onSelectRef.current(item.slug);
      });
      marker.addTo(layer);
    }

    // Fit bounds only if user hasn't selected a store and GPS didn't already focus the map.
    if (!selectedSlug && !userCoords) {
      if (located.length === 1) {
        map.setView([located[0]!.latitude, located[0]!.longitude], 15);
      } else if (located.length > 1) {
        const bounds = L.latLngBounds(located.map((item) => [item.latitude, item.longitude] as [number, number]));
        map.fitBounds(bounds, { padding: [64, 64], maxZoom: 15 });
      }
    }
  }, [located, selectedSlug, userCoords]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedSlug) return;
    const target = located.find((item) => item.slug === selectedSlug);
    if (!target) return;
    map.setView([target.latitude, target.longitude], Math.max(map.getZoom(), 16), { animate: true });
  }, [selectedSlug, located]);

  if (!MAPTILER_KEY) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-surface p-6 text-center text-sm text-muted-foreground" role="status">
        Peta sedang tidak bisa dimuat. Daftar toko di bawah tetap bisa dipakai.
      </div>
    );
  }

  return (
    <div className="relative h-full w-full bg-surface">
      <div ref={containerRef} className="z-0 h-full w-full" aria-label="Peta lokasi lapak" />

      <button
        type="button"
        onClick={() => locateUser(true)}
        disabled={locating}
        aria-label="Pusatkan peta ke lokasi saya"
        title="Lokasi saya"
        className="absolute right-2.5 bottom-24 z-[400] flex size-10 cursor-pointer items-center justify-center rounded-xl border border-border bg-card text-foreground shadow-md transition-colors hover:bg-surface disabled:opacity-60"
      >
        <Crosshair aria-hidden className={`size-4 text-primary-strong ${locating ? 'animate-pulse' : ''}`} />
      </button>
    </div>
  );
}
