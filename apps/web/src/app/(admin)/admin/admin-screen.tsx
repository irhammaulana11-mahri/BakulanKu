'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { AdminShell, type AdminNotifications } from '@/components/admin/admin-shell';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage, isLoginRequired } from '@/lib/api';
import { AuditLog } from '@/components/admin/audit-log';
import { BackupPanel } from '@/components/admin/backup-panel';
import { AdminSummary } from '@/components/admin/summary';
import { AdminProfilePanel } from '@/components/admin/admin-profile-panel';
import { StoreDetail } from '@/components/admin/store-detail';
import { StoreDirectory } from '@/components/admin/store-directory';
import { UserDetail } from '@/components/admin/user-detail';
import { UserDirectory } from '@/components/admin/user-directory';
import { ADMIN_LOGIN } from '@/lib/login';
import { forgetSignedIn, homeFor } from '@/lib/signed-in';
import { PlanRequestQueue } from '@/components/admin/plan-request-queue';
import { RegistrationQueue } from './registration-queue';
import { SettingsForm } from './settings-form';
import { TotpForm } from './totp-form';

const SECTIONS = {
  summary: {
    href: '/admin',
    menu: 'Dashboard',
    title: 'Dashboard Platform',
    description: 'Pantau ringkasan pendaftaran pedagang, status toko, dan aktivitas keamanan hari ini.',
  },
  registrations: {
    href: '/admin/verifikasi',
    menu: 'Verifikasi pedagang',
    title: 'Verifikasi Pedagang',
    description: 'Periksa data calon lapak dan ambil keputusan persetujuan atau penolakan.',
  },
  planRequests: {
    href: '/admin/permohonan',
    menu: 'Permohonan paket',
    title: 'Permohonan Paket',
    description: 'Periksa bukti transfer pedagang, lalu setujui atau tolak. Paket berubah hanya setelah disetujui.',
  },
  stores: {
    href: '/admin/toko',
    menu: 'Toko',
    title: 'Manajemen Toko',
    description: 'Kelola daftar lapak, status keaktifan, paket langganan, dan akses bantuan.',
  },
  users: {
    href: '/admin/pengguna',
    menu: 'Pengguna',
    title: 'Manajemen Pengguna',
    description: 'Lihat daftar pemilik lapak, karyawan, dan pengelola platform yang terdaftar.',
  },
  audit: {
    href: '/admin/audit',
    menu: 'Catatan audit',
    title: 'Catatan Audit',
    description: 'Telusuri riwayat tindakan sensitif dan percobaan akses yang ditolak di platform.',
  },
  backups: {
    href: '/admin/pencadangan',
    menu: 'Pencadangan',
    title: 'Pencadangan Database',
    description: 'Pantau riwayat cadangan database platform dan minta cadangan baru saat diperlukan.',
  },
  settings: {
    href: '/admin/pengaturan',
    menu: 'Pengaturan',
    title: 'Pengaturan Platform',
    description: 'Atur profil publik footer, harga paket langganan, rekening penerima, dan WhatsApp gateway.',
  },
  profile: {
    href: '/admin/profil',
    menu: 'Profil Saya',
    title: 'Profil Saya',
    description: 'Ubah nama tampilan akun admin Anda di BakulanKu.',
  },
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
  const [notifications, setNotifications] = useState<AdminNotifications>();

  const check = useCallback(async () => {
    try {
      const me = await api.request('getMe');
      const { user } = me;
      if (!user.isPlatformAdmin) {
        // A stall owner or employee who opened an admin address belongs at the stall.
        const home = homeFor(me);
        if (home) router.replace(home);
        return setGate({ state: 'not-admin' });
      }
      const { verified } = await api.request('getAdminTotp');
      setGate({ state: verified ? 'admin' : 'needs-code' });
    } catch (error) {
      setGate(isLoginRequired(error) ? { state: 'signed-out' } : { state: 'failed', error });
    }
  }, []);
  useEffect(() => void check(), [check]);

  useEffect(() => {
    if (gate.state !== 'admin') return;
    let active = true;
    Promise.all([
      api.request('getAdminSummary'),
      api.request('adminListPlanRequests', { query: { status: 'menunggu_review' } }).then((q) => q.pending).catch(() => 0),
    ]).then(([summary, waitingPlanRequests]) => {
      if (!active) return;
      setNotifications({
        waitingPlanRequests,
        waitingRegistrations: summary.registrations.waiting,
        trialsEndingSoon: summary.stores.trialsEndingIn7Days,
        refusedToday: summary.audit.refusedToday,
      });
    }).catch(() => {});
    return () => { active = false; };
  }, [gate.state, section]);
  const accessLost = useCallback((error: unknown) =>
    setGate({ state: isLoginRequired(error) ? 'signed-out' : 'needs-code' }), []);

  async function logout() {
    setLeaving(true);
    setLogoutError(undefined);
    try {
      await api.request('logout');
      forgetSignedIn();
      router.push(login);
    } catch (error) {
      if (isLoginRequired(error)) { forgetSignedIn(); router.push(login); }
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
        action={<Button asChild className="w-full sm:w-auto sm:min-w-44"><Link href={login}>Masuk</Link></Button>}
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
  else if (section === 'profile') content = <AdminProfilePanel />;
  else if (section === 'settings') content = <SettingsForm onAccessLost={accessLost} />;
  else if (section === 'planRequests') content = <PlanRequestQueue onAccessLost={accessLost} />;
  else if (section === 'stores') {
    content = detailId ? <StoreDetail storeId={detailId} onAccessLost={accessLost} /> : <StoreDirectory onAccessLost={accessLost} />;
  } else if (section === 'summary') {
    content = <AdminSummary onAccessLost={accessLost} />;
  } else if (section === 'audit') {
    content = <AuditLog storeId={storeId} onAccessLost={accessLost} />;
  } else if (section === 'backups') {
    content = <BackupPanel onAccessLost={accessLost} />;
  } else if (section === 'users') {
    content = detailId ? <UserDetail userId={detailId} onAccessLost={accessLost} /> : <UserDirectory onAccessLost={accessLost} />;
  }
  else content = <RegistrationQueue onAccessLost={accessLost} />;

  const isWideContent = gate.state !== 'needs-code';
  return (
    <AdminShell
      sections={SECTIONS}
      current={section}
      title={SECTIONS[section].menu}
      breadcrumbDetail={detailId ? 'Detail' : undefined}
      showMenu={gate.state === 'admin'}
      showPageHeader={gate.state === 'admin'}
      canLogout={gate.state === 'admin' || gate.state === 'needs-code'}
      leaving={leaving}
      logoutError={logoutError}
      onLogout={logout}
      notifications={notifications}
    >
      {/* Full-width workspace for tables and charts; gate/error states stay centered. */}
      {isWideContent ? content : <div className="mx-auto w-full max-w-md py-6">{content}</div>}
    </AdminShell>
  );
}
