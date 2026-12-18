'use client';

import { useRouter } from 'next/navigation';
import { AdminLoginForm } from '@/components/auth/admin-login-form';
import { RedirectIfSignedIn } from '@/components/auth/redirect-if-signed-in';
import { destinationAfterAdminLogin } from '@/lib/login';
import { rememberSignedIn } from '@/lib/signed-in';

export function AdminLoginScreen() {
  const router = useRouter();
  return (
    <>
      <RedirectIfSignedIn admin />
      <AdminLoginForm
        // Read at sign-in time, so the page itself stays static.
        onSignedIn={() => {
          rememberSignedIn();
          router.replace(destinationAfterAdminLogin(new URLSearchParams(window.location.search).get('next')));
        }}
      />
    </>
  );
}
