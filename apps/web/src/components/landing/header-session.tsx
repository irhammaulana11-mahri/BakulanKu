'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { api, isLoginRequired } from '@/lib/api';
import { forgetSignedIn, hasSignedInHint, homeFor } from '@/lib/signed-in';

/**
 * "Masuk" for a visitor; "Buka lapak" or "Buka admin" for someone who is signed in (a link, never a forced redirect: the owner may
 * want to read the landing page). It asks `/v1/me` only on a device that has signed in before, so a first-time visitor makes no request.
 */
export function HeaderSession() {
  const [home, setHome] = useState<{ href: string; label: string }>();
  useEffect(() => {
    if (!hasSignedInHint()) return;
    const controller = new AbortController();
    api.request('getMe', { signal: controller.signal })
      .then((me) => {
        const href = homeFor(me);
        if (href) setHome({ href, label: href === '/admin' ? 'Buka admin' : 'Buka lapak' });
      })
      .catch((error) => { if (isLoginRequired(error)) forgetSignedIn(); });
    return () => controller.abort();
  }, []);
  return (
    <Button asChild variant={home ? 'default' : 'ghost'}>
      <Link href={home?.href ?? '/masuk'} prefetch={false}>{home?.label ?? 'Masuk'}</Link>
    </Button>
  );
}
