import { useEffect } from 'react';
import { isAccessLost } from '@/app/(admin)/admin/access';
import { api } from '@/lib/api';
import type { BackupList } from './backup-format';

const POLL_INTERVAL_MS = 3_000;

/** While a backup or a verification is running, ask for the list every few seconds, only while the tab is visible. */
export function useBackupPolling({ enabled, onAccessLost, setData }: {
  enabled: boolean;
  onAccessLost: (error: unknown) => void;
  setData: (next: BackupList) => void;
}) {
  useEffect(() => {
    if (!enabled) return;

    let timer: ReturnType<typeof setInterval> | null = null;
    let controller: AbortController | null = null;

    const poll = () => {
      if (document.visibilityState !== 'visible') return;
      controller?.abort();
      controller = new AbortController();
      api.request('getAdminBackups', { signal: controller.signal }).then(
        (next) => {
          setData(next);
        },
        (err: unknown) => {
          if (controller?.signal.aborted) return;
          if (isAccessLost(err)) onAccessLost(err);
        },
      );
    };

    const startTimer = () => {
      if (timer !== null) return;
      timer = setInterval(poll, POLL_INTERVAL_MS);
    };

    const stopTimer = () => {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
      controller?.abort();
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        poll();
        startTimer();
      } else {
        stopTimer();
      }
    };

    if (document.visibilityState === 'visible') startTimer();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      stopTimer();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [enabled, onAccessLost, setData]);
}
