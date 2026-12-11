'use client';

import { Copy, Link2, Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { shareHref, storeUrl } from '@/lib/store/share';
import { useMerchantStore } from '../merchant-store';

export function ShareLink() {
  const { store } = useMerchantStore();
  // The address of this site is only known in the browser.
  const [url, setUrl] = useState('');
  const [notice, setNotice] = useState('');
  const [copyError, setCopyError] = useState('');
  useEffect(() => setUrl(storeUrl(window.location.origin, store.slug)), [store.slug]);

  async function copy() {
    setCopyError('');
    try {
      await navigator.clipboard.writeText(url);
      setNotice('Link toko disalin.');
    } catch {
      setCopyError('Tidak bisa menyalin otomatis. Tekan lama pada link di atas, lalu salin.');
    }
  }

  return (
    <div className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-card">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong"
        >
          <Link2 className="size-5" />
        </span>
        <div>
          <h3 className="text-base font-extrabold">Link Katalog Toko</h3>
          <p className="text-xs text-muted-foreground">
            Bagikan link ini ke pelanggan agar bisa langsung memesan dari WhatsApp atau browser.
          </p>
        </div>
      </div>

      <p
        data-testid="link-toko"
        className="rounded-xl border border-border bg-surface/70 px-3.5 py-2.5 text-sm font-bold break-all"
      >
        {url || '…'}
      </p>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <Button
          type="button"
          variant="ghost"
          onClick={copy}
          className="gap-2 border border-border bg-card text-foreground hover:bg-surface"
        >
          <Copy aria-hidden className="size-4" />
          Salin link
        </Button>
        <Button asChild className="gap-2">
          <a href={shareHref(store.name, url)} target="_blank" rel="noreferrer">
            <Share2 aria-hidden className="size-4" />
            Bagikan ke WhatsApp
          </a>
        </Button>
      </div>

      {copyError && <p role="status" className="text-xs text-muted-foreground">{copyError}</p>}
    </div>
  );
}
