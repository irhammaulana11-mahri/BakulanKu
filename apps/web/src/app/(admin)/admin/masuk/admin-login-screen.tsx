'use client';

import { useRouter } from 'next/navigation';
import { LoginForm } from '@/components/auth/login-form';
import { destinationAfterAdminLogin } from '@/lib/login';

export function AdminLoginScreen() {
  const router = useRouter();
  return (
    <LoginForm
      // Read at sign-in time, so the page itself stays static.
      onSignedIn={() => router.replace(destinationAfterAdminLogin(new URLSearchParams(window.location.search).get('next')))}
    />
  );
}
