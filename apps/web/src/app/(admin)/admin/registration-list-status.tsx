import { ErrorBlock } from '@/components/error-block';
import { StatusBlock } from '@/components/ui/status-block';

/** What to show under the list when it is loading, empty, filtered to nothing or failed. */
export function RegistrationListStatus({ loading, error, itemCount, filteredCount, hasMore, onRetry }: {
  loading: boolean; error: unknown; itemCount: number; filteredCount: number; hasMore: boolean; onRetry: () => void;
}) {
  return (
    <>
      {loading && itemCount === 0 && <div className="p-4"><StatusBlock kind="loading" title="Memuat pendaftaran…" /></div>}
      {!loading && error === undefined && itemCount === 0 && !hasMore && (
        <div className="p-4"><StatusBlock kind="empty" title="Belum ada pendaftaran di sini." /></div>
      )}
      {!loading && error === undefined && itemCount > 0 && filteredCount === 0 && (
        <div className="p-4"><StatusBlock kind="empty" title="Pendaftaran tidak ditemukan" description="Coba kata pencarian yang lain." /></div>
      )}
      {error !== undefined && <div className="p-4"><ErrorBlock error={error} onRetry={onRetry} /></div>}
    </>
  );
}
