'use client';

import { useRouter } from 'next/navigation';
import { LoginForm } from '@/components/auth/login-form';
import { destinationAfterLogin } from '@/lib/login';

export function LoginScreen() {
  const router = useRouter();
  return (
    <LoginForm
      // Read at sign-in time, so the page itself stays static.
      onSignedIn={(user) => router.replace(destinationAfterLogin(user, new URLSearchParams(window.location.search).get('next')))}
    />
  );
}
