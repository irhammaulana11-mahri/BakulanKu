'use client';

import { useRouter } from 'next/navigation';
import { AdminLoginForm } from '@/components/auth/admin-login-form';
import { destinationAfterAdminLogin } from '@/lib/login';

export function AdminLoginScreen() {
  const router = useRouter();
  return (
    <AdminLoginForm
      // Read at sign-in time, so the page itself stays static.
      onSignedIn={() => router.replace(destinationAfterAdminLogin(new URLSearchParams(window.location.search).get('next')))}
    />
  );
}
