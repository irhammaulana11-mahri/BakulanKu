'use client';

import { Copy, Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { shareHref, storeUrl } from '@/lib/store/share';
import { useMerchantStore } from '../merchant-store';

export function ShareLink() {
  const { store } = useMerchantStore();
  // The address of this site is only known in the browser.
  const [url, setUrl] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => setUrl(storeUrl(window.location.origin, store.slug)), [store.slug]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setMessage('Link disalin.');
    } catch {
      setMessage('Tidak bisa menyalin. Tekan lama pada link, lalu salin.');
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-card p-3">
      <p data-testid="link-toko" className="rounded-lg bg-muted p-3 font-semibold break-all">{url}</p>
      <Button asChild>
        <a href={shareHref(store.name, url)} target="_blank" rel="noreferrer"><Share2 aria-hidden />Bagikan ke WhatsApp</a>
      </Button>
      <Button variant="outline" onClick={copy}><Copy aria-hidden />Salin link</Button>
      <p role="status" className="text-sm text-muted-foreground">{message}</p>
    </div>
  );
}
