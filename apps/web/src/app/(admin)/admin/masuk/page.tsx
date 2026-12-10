import type { Metadata } from 'next';
import { AdminLoginScreen } from './admin-login-screen';

// Not linked from anywhere public. Hiding the address is no protection: the password, the authenticator code and the lock after
// five failures are. This page only keeps the admin's sign-in apart from the public one.
export const metadata: Metadata = { title: 'Masuk admin', robots: { index: false, follow: false } };

export default function AdminLoginPage() {
  return (
    <main className="mx-auto max-w-md px-4 py-8">
      <h1 className="mb-1 text-2xl font-extrabold">Masuk admin BakulanKu</h1>
      <p className="mb-4 text-muted-foreground">Khusus pengelola platform. Masuk dengan surel, kata sandi, dan kode dari aplikasi authenticator.</p>
      <AdminLoginScreen />
    </main>
  );
}
