'use client';

import { useCallback, useEffect, useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { StarRow } from '@/components/buyer/store-reviews';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { TextAreaField } from '@/components/ui/text-area-field';
import { api, type ResponseOf } from '@/lib/api';
import { errorMessage } from '@/lib/api/errors';
import { formatTime } from '@/app/(admin)/admin/labels';

type AdminReview = ResponseOf<'listAdminStoreReviews'>['items'][number];

/** Asks for a mandatory reason before deleting a review, since it goes to the audit log. */
function DeleteReviewDialog({ onConfirm, onCancel }: { onConfirm: (reason: string) => Promise<void>; onCancel: () => void }) {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string>();
  const valid = reason.trim().length >= 3;

  const submit = async () => {
    if (!valid || saving) return;
    setSaving(true);
    setFormError(undefined);
    try {
      await onConfirm(reason.trim());
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div aria-hidden onClick={() => !saving && onCancel()} className="fixed inset-0 bg-foreground/50 backdrop-blur-xs" />
      <div role="alertdialog" aria-modal="true" className="relative z-10 w-full max-w-md rounded-2xl border bg-card p-6 shadow-xl">
        <h2 className="text-lg font-extrabold leading-snug">Hapus ulasan ini?</h2>
        <p className="mt-1 text-sm text-muted-foreground">Ulasan akan hilang dari halaman toko. Tindakan ini tercatat di audit.</p>
        <div className="mt-4">
          <TextAreaField
            label="Alasan (wajib, tercatat di audit)"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={300}
            hint="Minimal 3 huruf."
          />
        </div>
        <FormError message={formError} />
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>Batal</Button>
          <Button type="button" variant="destructive" loading={saving} disabled={!valid} onClick={submit}>Ya, hapus</Button>
        </div>
      </div>
    </div>
  );
}

export function StoreReviewsPanel({ storeId }: { storeId: string }) {
  const [items, setItems] = useState<AdminReview[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async (cursorValue?: string) => {
    const more = Boolean(cursorValue);
    if (more) setLoadingMore(true); else setLoading(true);
    setError(null);
    try {
      const page = await api.request('listAdminStoreReviews', { params: { targetStoreId: storeId }, query: cursorValue ? { cursor: cursorValue } : {} });
      setItems((prev) => (more ? [...(prev ?? []), ...page.items] : page.items));
      setCursor(page.nextCursor);
    } catch (err) {
      setError(err);
    } finally {
      if (more) setLoadingMore(false); else setLoading(false);
    }
  }, [storeId]);

  useEffect(() => { void load(); }, [load]);

  if (loading) return <StatusBlock kind="loading" title="Memuat ulasan…" />;
  if (error && items === null) return <ErrorBlock error={error} onRetry={() => void load()} />;
  if (!items || items.length === 0) {
    return <StatusBlock kind="empty" title="Belum ada ulasan" description="Pembeli belum memberi rating untuk toko ini." />;
  }

  return (
    <div className="space-y-3">
      <ul className="divide-y overflow-hidden rounded-2xl border bg-card px-5 shadow-card">
        {items.map((review) => (
          <li key={review.id} className="flex items-start justify-between gap-3 py-4 first:pt-5 last:pb-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-bold text-foreground">{review.buyerName}</p>
                <span className="text-xs tabular-nums text-muted-foreground">{review.buyerPhone}</span>
              </div>
              <div className="mt-1"><StarRow value={review.rating} /></div>
              {review.comment && <p className="mt-2 text-sm leading-relaxed text-foreground">{review.comment}</p>}
              <p className="mt-1 text-xs text-muted-foreground">{formatTime(review.createdAt)}</p>
            </div>
            <Button
              type="button" variant="ghost"
              className="shrink-0 border border-border bg-card text-xs text-destructive hover:bg-surface"
              onClick={() => setDeleting(review.id)}
            >
              Hapus
            </Button>
          </li>
        ))}
      </ul>
      {cursor && (
        <Button type="button" variant="ghost" loading={loadingMore} onClick={() => void load(cursor)}
          className="w-full border border-border bg-card text-foreground hover:bg-surface">
          Muat ulasan lainnya
        </Button>
      )}
      {deleting && (
        <DeleteReviewDialog
          onCancel={() => setDeleting(null)}
          onConfirm={async (reason) => {
            await api.request('deleteAdminStoreReview', { params: { targetStoreId: storeId, reviewId: deleting }, body: { reason } });
            setItems((prev) => (prev ?? []).filter((r) => r.id !== deleting));
            setDeleting(null);
          }}
        />
      )}
    </div>
  );
}
