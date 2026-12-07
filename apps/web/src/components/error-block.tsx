'use client';

import { RotateCw } from 'lucide-react';
import { errorMessage, isConnectionError, isRetryable } from '@/lib/api';
import { Button } from './ui/button';
import { StatusBlock } from './ui/status-block';

/** Shows any error from the API client in plain Indonesian, with "Coba lagi" when retrying can help. */
export function ErrorBlock({ error, onRetry, retrying = false }: { error: unknown; onRetry?: () => void; retrying?: boolean }) {
  const offline = isConnectionError(error);
  return (
    <StatusBlock
      kind={offline ? 'offline' : 'error'}
      title={offline ? 'Sinyal putus' : 'Gagal memuat'}
      description={errorMessage(error)}
      action={onRetry && isRetryable(error) && (
        <Button variant="outline" onClick={onRetry} loading={retrying}>
          {!retrying && <RotateCw aria-hidden />}
          Coba lagi
        </Button>
      )}
    />
  );
}
