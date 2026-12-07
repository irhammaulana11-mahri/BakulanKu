'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage, isLoginRequired } from '@/lib/api';
import { RegistrationQueue } from './registration-queue';
import { SettingsForm } from './settings-form';
import { TotpForm } from './totp-form';

const SECTIONS = {
  registrations: { href: '/admin', menu: 'Verifikasi pedagang' },
  settings: { href: '/admin/pengaturan', menu: 'Pengaturan' },
} as const;
type Section = keyof typeof SECTIONS;

type Gate = { state: 'checking' } | { state: 'signed-out' } | { state: 'not-admin' } | { state: 'needs-code' } | { state: 'admin' }
  | { state: 'failed'; error: unknown };

/** The API enforces who may decide; this only shows the right screen. */
export function AdminScreen({ section }: { section: Section }) {
  const login = `/masuk?next=${SECTIONS[section].href}`;
  const router = useRouter();
  const [gate, setGate] = useState<Gate>({ state: 'checking' });
  const [leaving, setLeaving] = useState(false);
  const [logoutError, setLogoutError] = useState<string>();

  const check = useCallback(async () => {
    try {
      const { user } = await api.request('getMe');
      if (!user.isPlatformAdmin) return setGate({ state: 'not-admin' });
      const { verified } = await api.request('getAdminTotp');
      setGate({ state: verified ? 'admin' : 'needs-code' });
    } catch (error) {
      setGate(isLoginRequired(error) ? { state: 'signed-out' } : { state: 'failed', error });
    }
  }, []);
  useEffect(() => void check(), [check]);
  const accessLost = useCallback((error: unknown) =>
    setGate({ state: isLoginRequired(error) ? 'signed-out' : 'needs-code' }), []);

  async function logout() {
    setLeaving(true);
    setLogoutError(undefined);
    try {
      await api.request('logout');
      router.push(login);
    } catch (error) {
      if (isLoginRequired(error)) router.push(login);
      else setLogoutError(errorMessage(error));
    } finally {
      setLeaving(false);
    }
  }

  let content: ReactNode;
  if (gate.state === 'checking') content = <StatusBlock kind="loading" title="Memeriksa akun…" />;
  else if (gate.state === 'failed') content = <ErrorBlock error={gate.error} onRetry={check} />;
  else if (gate.state === 'signed-out') {
    content = (
      <StatusBlock
        kind="empty"
        title="Silakan masuk dulu"
        description="Halaman ini untuk admin BakulanKu."
        action={<Button asChild><Link href={login}>Masuk</Link></Button>}
      />
    );
  } else if (gate.state === 'not-admin') {
    content = (
      <StatusBlock
        kind="empty"
        title="Halaman ini khusus admin"
        description="Nomor Anda tidak terdaftar sebagai admin. Kalau Anda pedagang, buka halaman toko Anda."
        action={(
          <div className="flex flex-col gap-2">
            <Button asChild><Link href="/pedagang/pesanan">Buka toko saya</Link></Button>
            <Button variant="outline" onClick={logout} loading={leaving}>Masuk dengan nomor lain</Button>
          </div>
        )}
      />
    );
  } else if (gate.state === 'needs-code') content = <TotpForm onVerified={check} onAccessLost={accessLost} />;
  else if (section === 'settings') content = <SettingsForm onAccessLost={accessLost} />;
  else content = <RegistrationQueue onAccessLost={accessLost} />;

  return (
    <main className="mx-auto max-w-md px-4 py-6">
      {gate.state === 'admin' && (
        <nav aria-label="Menu admin" className="mb-4 grid grid-cols-2 gap-2">
          {Object.entries(SECTIONS).map(([key, { href, menu }]) => (
            <Button key={key} asChild variant={key === section ? 'default' : 'outline'} className="px-2 text-center">
              <Link href={href} aria-current={key === section ? 'page' : undefined}>{menu}</Link>
            </Button>
          ))}
        </nav>
      )}
      <h1 className="mb-4 text-2xl font-extrabold">{SECTIONS[section].menu}</h1>
      {content}
      {(gate.state === 'admin' || gate.state === 'needs-code') && <Button variant="ghost" className="mt-6 w-full" onClick={logout} loading={leaving}>Keluar</Button>}
      <div className="mt-3"><FormError message={logoutError} /></div>
    </main>
  );
}
