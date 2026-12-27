import Link from 'next/link';
import type { ReactNode } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { ApiError } from '@/lib/api';

function Shell({ embedded, children, loading }: { embedded: boolean; children: ReactNode; loading?: boolean }) {
  if (embedded) return loading ? <div className="py-2">{children}</div> : <div className="flex flex-col gap-4">{children}</div>;
  return (
    <main className={loading ? 'mx-auto max-w-7xl px-4 pt-6 pb-24 sm:px-6 lg:px-10' : 'mx-auto flex max-w-7xl flex-col gap-4 px-4 pt-6 pb-24 sm:px-6 lg:px-10'}>
      <h1 className="sr-only">Status pesanan</h1>
      {children}
    </main>
  );
}

/** First load of the order. */
export function OrderStatusLoading({ embedded }: { embedded: boolean }) {
  return (
    <Shell embedded={embedded} loading>
      <StatusBlock kind="loading" title="Memuat status pesanan..." />
    </Shell>
  );
}

/** The order could not be loaded: missing link, not found, or a generic failure with retry. */
export function OrderStatusLoadFailure({ embedded, orderId, error, onRetry }: {
  embedded: boolean;
  orderId: string;
  error: unknown;
  onRetry: () => void;
}) {
  const needsLogin = error instanceof ApiError && error.status === 401;
  const notFound = error instanceof ApiError && error.status === 404;
  const loginHref = `/masuk?next=${encodeURIComponent(`/pesanan/${orderId}`)}`;
  const content = needsLogin || notFound ? (
    <StatusBlock
      kind={needsLogin ? 'error' : 'empty'}
      title={needsLogin ? 'Link pesanan diperlukan' : 'Pesanan tidak ditemukan'}
      description={
        needsLogin
          ? 'Buka lagi link pesanan dari WhatsApp. Kalau Anda memesan saat sudah masuk, masuk kembali dengan nomor WhatsApp.'
          : error.message
      }
      action={(
        <Button asChild variant="outline">
          <Link href={needsLogin ? loginHref : '/'}>
            {needsLogin ? 'Masuk dengan nomor WhatsApp' : 'Kembali ke beranda'}
          </Link>
        </Button>
      )}
    />
  ) : (
    <ErrorBlock error={error} onRetry={onRetry} />
  );
  return <Shell embedded={embedded}>{content}</Shell>;
}
