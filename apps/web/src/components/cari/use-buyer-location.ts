'use client';

import { useCallback, useEffect, useState } from 'react';

export type Coords = [latitude: number, longitude: number];

/** A permission prompt left unanswered calls neither callback; after this long the stalls load without a radius. */
const GIVE_UP_MS = 8000;

/**
 * The buyer's point, asked once on arrival. `pending` is true until we have it or know we will not, so the page does not
 * fetch every stall first and then throw most of them away.
 */
export function useBuyerLocation() {
  const [coords, setCoords] = useState<Coords | null>(null);
  const [pending, setPending] = useState(true);
  const [locating, setLocating] = useState(false);

  const locate = useCallback((then?: (found: Coords) => void) => {
    if (!navigator.geolocation) {
      setPending(false);
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const found: Coords = [position.coords.latitude, position.coords.longitude];
        setCoords(found);
        setPending(false);
        setLocating(false);
        then?.(found);
      },
      () => {
        setPending(false);
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: GIVE_UP_MS },
    );
  }, []);

  useEffect(() => {
    locate();
    const timer = window.setTimeout(() => setPending(false), GIVE_UP_MS);
    return () => window.clearTimeout(timer);
  }, [locate]);

  return { coords, pending, locating, locate };
}
