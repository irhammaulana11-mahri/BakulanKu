'use client';

import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo, useRef } from 'react';
import type { ResponseOf } from '@/lib/api';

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

function pinIcon(selected: boolean, isOpen: boolean | null): L.DivIcon {
  const fill = selected ? '#B5562E' : isOpen ? '#5C6B3A' : '#8F3F1E';
  const ring = selected ? '#2B2118' : '#FFFFFF';
  const size = selected ? 36 : 30;
  return L.divIcon({
    className: 'bakulanku-map-pin',
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
    popupAnchor: [0, -size + 4],
    html: `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 2px 4px rgba(43,33,24,0.28));">
      <path d="M12 2C7.86 2 4.5 5.36 4.5 9.5C4.5 14.9 12 22 12 22C12 22 19.5 14.9 19.5 9.5C19.5 5.36 16.14 2 12 2Z" fill="${fill}" stroke="${ring}" stroke-width="1.8"/>
      <circle cx="12" cy="9.5" r="3" fill="#FFFFFF"/>
    </svg>`,
  });
}

function popupHtml(item: StoreItem): string {
  const location = [item.marketName, item.city && item.marketName ? item.city : null, item.stall ? `Los ${item.stall}` : null]
    .filter((v): v is string => Boolean(v))
    .map(escapeHtml)
    .join(' · ');
  const status = item.isOpen === null
    ? ''
    : `<span style="display:inline-block;margin-top:4px;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;background:${item.isOpen ? '#EEF3E4' : '#F6F1E7'};color:${item.isOpen ? '#3F4B24' : '#5A4632'};">${item.isOpen ? 'Buka' : 'Tutup'}</span>`;
  const googleMapsUrl = typeof item.latitude === 'number' && typeof item.longitude === 'number'
    ? `https://www.google.com/maps?q=${item.latitude},${item.longitude}`
    : '';
  return `
    <div style="min-width:190px;font-family:inherit;color:#2B2118;">
      <div style="font-weight:800;font-size:14px;line-height:1.3;">${escapeHtml(item.name)}</div>
      ${location ? `<div style="margin-top:2px;font-size:12px;color:#5A4632;">${location}</div>` : ''}
      ${status}
      <div style="margin-top:8px;padding-top:8px;border-top:1px solid #E7DCC6;display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <a href="/${encodeURIComponent(item.slug)}" style="font-size:12px;font-weight:700;color:#8F3F1E;text-decoration:none;">
          Kunjungi lapak →
        </a>
        ${googleMapsUrl ? `<a href="${googleMapsUrl}" target="_blank" rel="noopener noreferrer" style="font-size:11px;font-weight:600;color:#5A4632;text-decoration:underline;">Google Maps</a>` : ''}
      </div>
    </div>
  `;
}

/** Interactive OpenStreetMap view of stalls that have latitude & longitude coordinates. */
export function StoresMap({ items, selectedSlug, onSelect }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const markersRef = useRef<Map<string, L.Marker>>(new Map());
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
      zoomControl: true,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://mt{s}.google.com/vt/lyrs=m&hl=id&x={x}&y={y}&z={z}', {
      subdomains: ['0', '1', '2', '3'],
      attribution: '&copy; Google Maps',
      maxZoom: 20,
    }).addTo(map);

    const layer = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = layer;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      markersRef.current.clear();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    markersRef.current.clear();

    for (const item of located) {
      const marker = L.marker([item.latitude, item.longitude], {
        icon: pinIcon(item.slug === selectedSlug, item.isOpen),
        title: item.name,
      });
      marker.bindPopup(popupHtml(item));
      marker.on('click', () => {
        onSelectRef.current(item.slug);
      });
      marker.addTo(layer);
      markersRef.current.set(item.slug, marker);
    }

    if (located.length === 1) {
      map.setView([located[0]!.latitude, located[0]!.longitude], 15);
    } else if (located.length > 1) {
      const bounds = L.latLngBounds(located.map((item) => [item.latitude, item.longitude] as [number, number]));
      map.fitBounds(bounds, { padding: [44, 44], maxZoom: 15 });
    } else {
      map.setView(DEFAULT_CENTER, DEFAULT_ZOOM);
    }
  }, [located, selectedSlug]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedSlug) return;
    const target = located.find((item) => item.slug === selectedSlug);
    const marker = markersRef.current.get(selectedSlug);
    if (!target || !marker) return;
    map.panTo([target.latitude, target.longitude], { animate: true });
    marker.openPopup();
  }, [selectedSlug, located]);

  return (
    <div className="relative h-[360px] w-full overflow-hidden rounded-2xl border bg-surface sm:h-[440px] lg:h-[560px]">
      <div ref={containerRef} className="z-0 h-full w-full" aria-label="Peta lokasi lapak" />
      {located.length === 0 && (
        <div className="pointer-events-none absolute inset-x-3 top-3 z-[400] flex justify-center">
          <p className="rounded-full border border-border bg-card/95 px-3.5 py-1.5 text-xs font-medium text-foreground shadow-sm backdrop-blur-xs">
            Belum ada lapak di hasil ini yang memiliki titik koordinat peta.
          </p>
        </div>
      )}
    </div>
  );
}
