'use client';

import { useRouter } from 'next/navigation';
import { LoginForm } from '@/components/auth/login-form';
import { RedirectIfSignedIn } from '@/components/auth/redirect-if-signed-in';
import { destinationAfterLogin } from '@/lib/login';
import { rememberSignedIn } from '@/lib/signed-in';

export function LoginScreen() {
  const router = useRouter();
  return (
    <>
      <RedirectIfSignedIn />
      <LoginForm
        // Read at sign-in time, so the page itself stays static.
        onSignedIn={(user) => {
          rememberSignedIn();
          router.replace(destinationAfterLogin(user, new URLSearchParams(window.location.search).get('next')));
        }}
      />
    </>
  );
}
