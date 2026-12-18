'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { api } from '@/lib/api';
import { destinationAfterAdminLogin, destinationAfterLogin } from '@/lib/login';
import { homeFor } from '@/lib/signed-in';

/**
 * Someone who is already signed in has no use for a sign-in page: send them where they belong (the same place a fresh sign-in
 * goes, `?next=` included). Any failure, or a person with no home page (a buyer), leaves the page as it is. On the admin sign-in
 * only an admin is sent on; whoever else comes there may still sign in as the admin.
 */
export function RedirectIfSignedIn({ admin = false }: { admin?: boolean }) {
  const router = useRouter();
  useEffect(() => {
    const controller = new AbortController();
    api.request('getMe', { signal: controller.signal })
      .then((me) => {
        if (!homeFor(me) || (admin && !me.user.isPlatformAdmin)) return;
        const next = new URLSearchParams(window.location.search).get('next');
        router.replace(admin ? destinationAfterAdminLogin(next) : destinationAfterLogin(me.user, next));
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [admin, router]);
  return null;
}
