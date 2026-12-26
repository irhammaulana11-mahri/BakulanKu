'use client';

import { Star } from 'lucide-react';
import { useState } from 'react';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { TextAreaField } from '@/components/ui/text-area-field';
import { api, errorMessage } from '@/lib/api';
import type { BuyerOrder } from '@/lib/buyer/order-status';
import { cn } from '@/lib/utils';

/** Shown once the order is "selesai": one rating per order, editable any time after. */
export function OrderReviewCard({ order, orderToken, onSaved }: {
  order: BuyerOrder; orderToken: string | undefined; onSaved: (next: BuyerOrder) => void;
}) {
  const [rating, setRating] = useState(order.review?.rating ?? 0);
  const [hovered, setHovered] = useState(0);
  const [comment, setComment] = useState(order.review?.comment ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);

  async function submit() {
    if (rating < 1) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await api.request('submitOrderReview', {
        params: { orderId: order.id },
        body: { rating, comment: comment.trim() || null },
        ...(orderToken ? { orderToken } : {}),
      });
      onSaved(updated);
      setSaved(true);
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border bg-card p-5 shadow-card">
      <h2 className="border-b pb-3 text-base font-extrabold">
        {order.review ? 'Rating Anda untuk toko ini' : 'Beri rating untuk toko ini'}
      </h2>
      <div role="radiogroup" aria-label="Rating" className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((value) => {
          const filled = (hovered || rating) >= value;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={rating === value}
              aria-label={`${value} bintang`}
              onMouseEnter={() => setHovered(value)}
              onMouseLeave={() => setHovered(0)}
              onClick={() => { setRating(value); setSaved(false); }}
              className="flex size-12 items-center justify-center rounded-lg hover:bg-surface"
            >
              <Star aria-hidden className={cn('size-7', filled ? 'fill-primary text-primary' : 'text-muted-foreground')} />
            </button>
          );
        })}
      </div>
      <TextAreaField
        label="Komentar (opsional)"
        placeholder="Ceritakan pengalaman belanja Anda di toko ini"
        value={comment}
        onChange={(event) => { setComment(event.target.value); setSaved(false); }}
        maxLength={500}
      />
      {error ? <FormError message={errorMessage(error)} /> : null}
      {saved && !error && <p className="text-sm font-semibold text-success-strong">Rating tersimpan. Terima kasih!</p>}
      <Button type="button" loading={saving} disabled={rating < 1} onClick={() => void submit()} className="w-full">
        {order.review ? 'Simpan perubahan' : 'Kirim rating'}
      </Button>
    </section>
  );
}
