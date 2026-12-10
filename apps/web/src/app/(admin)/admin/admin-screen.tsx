'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { AdminShell } from '@/components/admin/admin-shell';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage, isLoginRequired } from '@/lib/api';
import { AuditLog } from '@/components/admin/audit-log';
import { AdminSummary } from '@/components/admin/summary';
import { StoreDetail, StoreDirectory, UserDetail, UserDirectory } from '@/components/admin/directory';
import { ADMIN_LOGIN } from '@/lib/login';
import { RegistrationQueue } from './registration-queue';
import { SettingsForm } from './settings-form';
import { TotpForm } from './totp-form';

const SECTIONS = {
  summary: { href: '/admin/ringkasan', menu: 'Ringkasan' },
  registrations: { href: '/admin', menu: 'Verifikasi pedagang' },
  stores: { href: '/admin/toko', menu: 'Toko' },
  users: { href: '/admin/pengguna', menu: 'Pengguna' },
  audit: { href: '/admin/audit', menu: 'Catatan audit' },
  settings: { href: '/admin/pengaturan', menu: 'Pengaturan' },
} as const;
type Section = keyof typeof SECTIONS;

type Gate = { state: 'checking' } | { state: 'signed-out' } | { state: 'not-admin' } | { state: 'needs-code' } | { state: 'admin' }
  | { state: 'failed'; error: unknown };

/** The API enforces who may decide; this only shows the right screen. */
export function AdminScreen({ section, detailId, storeId }: { section: Section; detailId?: string; storeId?: string }) {
  const login = `${ADMIN_LOGIN}?next=${SECTIONS[section].href}${detailId ? `/${detailId}` : ''}${storeId ? `?storeId=${storeId}` : ''}`;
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
  else if (section === 'stores') {
    content = detailId ? <StoreDetail storeId={detailId} onAccessLost={accessLost} /> : <StoreDirectory onAccessLost={accessLost} />;
  } else if (section === 'summary') {
    content = <AdminSummary onAccessLost={accessLost} />;
  } else if (section === 'audit') {
    content = <AuditLog storeId={storeId} onAccessLost={accessLost} />;
  } else if (section === 'users') {
    content = detailId ? <UserDetail userId={detailId} onAccessLost={accessLost} /> : <UserDirectory onAccessLost={accessLost} />;
  }
  else content = <RegistrationQueue onAccessLost={accessLost} />;

  const isQueue = gate.state === 'admin' && section !== 'settings' && !detailId;
  return (
    <AdminShell
      sections={SECTIONS}
      current={section}
      title={SECTIONS[section].menu}
      showMenu={gate.state === 'admin'}
      canLogout={gate.state === 'admin' || gate.state === 'needs-code'}
      leaving={leaving}
      logoutError={logoutError}
      onLogout={logout}
    >
      {/* A table may use the whole width; forms and messages stay readable. */}
      {isQueue ? content : <div className="max-w-xl">{content}</div>}
    </AdminShell>
  );
}
