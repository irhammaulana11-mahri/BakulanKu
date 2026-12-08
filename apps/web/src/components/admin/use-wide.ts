'use client';

import { useSyncExternalStore } from 'react';

/** The width from which the admin screens use a sidebar and tables (Tailwind `lg`). */
const QUERY = '(min-width: 1024px)';

function subscribe(onChange: () => void) {
  const media = window.matchMedia(QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

/**
 * True on a wide screen. One DOM per width instead of two hidden copies, so every row and button exists once.
 * The server and the first paint say false (phone layout); the lists load after mount, so nothing visible flips.
 */
export function useWide() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false);
}
