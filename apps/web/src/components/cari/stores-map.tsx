'use client';

import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import type { ResponseOf } from '@/lib/api';
import { MAPTILER_ATTRIBUTION, MAPTILER_KEY, MAPTILER_TILE_URL } from '@/lib/map-tiles';

type StoreItem = ResponseOf<'searchStores'>['items'][number];

interface Props {
  items: StoreItem[];
  selectedSlug?: string;
  onSelect: (slug: string) => void;
  /** The buyer's point, owned by the page because the search needs it too. */
  userCoords: [number, number] | null;
  locating: boolean;
  onLocate: (then: (found: [number, number]) => void) => void;
  /** Set once the buyer moves the slider: the map then shows that whole distance around them. */
  fitRadiusKm: number | null;
}

/** Close enough to tell one stall from the next (PO decision, 18 Des 2026). */
const BUYER_ZOOM = 18;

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
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: '<div class="bk-user-dot"><div class="bk-user-dot__core"></div></div>',
  });
}

/** Full-viewport map view with BakulanKu store pins and visitor auto-geolocation. */
export function StoresMap({ items, selectedSlug, onSelect, userCoords, locating, onLocate, fitRadiusKm }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const userLayerRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const located = useMemo(
    () => items.filter((item): item is StoreItem & { latitude: number; longitude: number } => (
      typeof item.latitude === 'number' && Number.isFinite(item.latitude)
      && typeof item.longitude === 'number' && Number.isFinite(item.longitude)
    )),
    [items],
  );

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

    return () => {
      window.clearTimeout(sizeTimer);
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      userLayerRef.current = null;
      layerRef.current = null;
    };
  }, []);

  // Once, when the point first arrives; later moves of the map are the buyer's own.
  const centred = useRef(false);
  useEffect(() => {
    if (!userCoords || centred.current || !mapRef.current) return;
    centred.current = true;
    mapRef.current.setView(userCoords, BUYER_ZOOM, { animate: true });
  }, [userCoords]);

  useEffect(() => {
    if (!userCoords || fitRadiusKm === null || !mapRef.current) return;
    mapRef.current.fitBounds(L.latLng(userCoords).toBounds(fitRadiusKm * 2000), { animate: true });
  }, [userCoords, fitRadiusKm]);

  useEffect(() => {
    const userLayer = userLayerRef.current;
    if (!userLayer) return;
    userLayer.clearLayers();
    if (userCoords) {
      L.marker(userCoords, { icon: userDotIcon(), title: 'Lokasi Anda', zIndexOffset: 400 }).addTo(userLayer);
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
        onClick={() => onLocate((found) => mapRef.current?.setView(found, BUYER_ZOOM, { animate: true }))}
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
