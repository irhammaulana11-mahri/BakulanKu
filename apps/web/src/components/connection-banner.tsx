'use client';

import { WifiOff } from 'lucide-react';
import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

export function useOnline(): boolean {
  // The server cannot know; assume online so the first render matches.
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
}

/** Thin bar at the top while the phone has no connection. */
export function ConnectionBanner() {
  const online = useOnline();
  return (
    <div role="status" aria-live="polite" className="sticky top-0 z-50">
      {!online && (
        <p className="flex min-h-10 items-center justify-center gap-2 bg-foreground px-4 py-2 text-sm font-semibold text-background">
          <WifiOff aria-hidden className="size-4 shrink-0" />
          Sinyal putus. Periksa internet Anda.
        </p>
      )}
    </div>
  );
}
