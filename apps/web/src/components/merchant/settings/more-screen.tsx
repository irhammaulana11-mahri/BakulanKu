'use client';

import { canUse } from '@bakulanku/shared';
import {
  ArrowRightLeft,
  BookOpen,
  Calculator,
  ChevronRight,
  ClipboardCheck,
  Clock,
  CreditCard,
  Crown,
  HelpCircle,
  LayoutGrid,
  MessageSquare,
  PackagePlus,
  PackageSearch,
  Printer,
  Receipt,
  ShieldBan,
  Store,
  Users,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AdminTabs, type AdminTabItem } from '@/components/admin/tabs';
import { useMerchantStore } from '../merchant-store';
import { storePlan } from '@/lib/merchant/access';
import { PageHeader } from '../page-header';
import { BankAccountSection } from './bank-account';
import { BillingSection } from './billing';
import { PrinterSettingsSection } from './printer-settings';
import { QrisSection } from './qris';
import { BlockedNumbersSection } from './blocked-numbers';
import { SettingsForm } from './settings-form';
import { ShareLink } from './share-link';
import { StaffSection } from './staff';
import { StallsSection } from './stalls';
import { WaSettingsSection } from './wa-settings';

type MoreTab = 'toko' | 'keamanan' | 'pembayaran' | 'whatsapp' | 'printer' | 'karyawan' | 'langganan' | 'fitur';

interface FeatureShortcut {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
}

const STATIC_LINKS: FeatureShortcut[] = [
  { href: '/pedagang/mulai', label: 'Panduan mulai', description: 'Langkah awal menyiapkan lapak Anda.', icon: BookOpen },
  { href: '/bantuan', label: 'Bantuan', description: 'Jawaban pertanyaan yang sering ditanyakan.', icon: HelpCircle },
];

export function MoreScreen() {
  const { store, stalls } = useMerchantStore();
  const canSettings = store.permissions.includes('toko.pengaturan');
  const canStaff = store.permissions.includes('karyawan.kelola');
  const canBilling = store.permissions.includes('langganan.kelola');
  const canStalls = stalls.length > 1 || store.permissions.includes('lapak.kelola');

  const tabs: AdminTabItem<MoreTab>[] = [
    { id: 'toko', label: 'Toko & Jam Buka', icon: Store },
    ...(canSettings ? [{ id: 'pembayaran' as const, label: 'Pembayaran', icon: CreditCard }] : []),
    ...(canSettings ? [{ id: 'whatsapp' as const, label: 'WhatsApp', icon: MessageSquare }] : []),
    { id: 'printer' as const, label: 'Printer', icon: Printer },
    ...(canStaff ? [{ id: 'karyawan' as const, label: 'Karyawan', icon: Users }] : []),
    ...(canBilling ? [{ id: 'langganan' as const, label: 'Langganan', icon: Crown }] : []),
    ...(canSettings ? [{ id: 'keamanan' as const, label: 'Keamanan', icon: ShieldBan }] : []),
    { id: 'fitur', label: 'Fitur & Panduan', icon: LayoutGrid },
  ];

  const [preferredTab, setPreferredTab] = useState<MoreTab>('toko');
  useEffect(() => {
    const tabParam = new URLSearchParams(window.location.search).get('tab') as MoreTab | null;
    if (tabParam) setPreferredTab(tabParam);
  }, []);
  const activeTab = tabs.some((t) => t.id === preferredTab) ? preferredTab : 'toko';

  const shortcuts: FeatureShortcut[] = [
    ...(store.permissions.includes('kasir.transaksi')
      ? [{ href: '/pedagang/kasir', label: 'Kasir', description: 'Jual langsung ke pembeli yang datang ke lapak.', icon: Calculator }]
      : []),
    ...(store.permissions.includes('bon.lihat')
      ? [{ href: '/pedagang/bon', label: 'Bon pelanggan', description: 'Catat dan tagih bon pelanggan.', icon: Receipt }]
      : []),
    ...(store.permissions.includes('kulakan.catat')
      ? [{ href: '/pedagang/kulakan', label: 'Kulakan', description: 'Catat belanja stok dan modal.', icon: PackagePlus }]
      : []),
    ...(store.permissions.includes('stok.opname')
      ? [{ href: '/pedagang/opname', label: 'Stok opname', description: 'Sesuaikan stok fisik di rak.', icon: ClipboardCheck }]
      : []),
    ...(store.permissions.includes('stok.lihat') && canUse('stock_report', storePlan(store))
      ? [{ href: '/pedagang/laporan-stok', label: 'Laporan stok', description: 'Lihat keluar masuk barang per periode.', icon: PackageSearch }]
      : []),
    ...(store.permissions.includes('lapak.kelola') && canUse('multi_stall', storePlan(store))
      ? [{ href: '/pedagang/transfer-stok', label: 'Stok semua lapak', description: 'Lihat stok tiap lapak dan pindahkan barang antar lapak.', icon: ArrowRightLeft }]
      : []),
    ...(store.permissions.includes('tim.kelola')
      ? [{ href: '/pedagang/tim', label: 'Tim dan absensi', description: 'Catat pekerja dan siapa yang masuk hari ini.', icon: Users }]
      : []),
    ...(!store.permissions.includes('tim.kelola') && store.permissions.includes('absensi.mandiri') && canUse('workforce', storePlan(store))
      ? [{ href: '/pedagang/absen', label: 'Absen', description: 'Catat jam masuk dan pulang Anda.', icon: Clock }]
      : []),
    ...STATIC_LINKS,
  ];

  return (
    <main className="w-full pb-24 lg:pb-4">
      <PageHeader
        title="Pengaturan & Lainnya"
        subtitle={`Kelola lapak, pembayaran, karyawan, dan pintasan fitur ${store.name}.`}
      />

      <div className="space-y-6">
        <AdminTabs items={tabs} value={activeTab} onChange={setPreferredTab} ariaLabel="Menu pengaturan toko" />

        {activeTab === 'toko' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
              <div className={canSettings ? 'space-y-6 lg:col-span-5' : 'space-y-6 lg:col-span-12'}>
                <section aria-labelledby="link" className="flex flex-col gap-2">
                  <h2 id="link" className="text-base font-extrabold">Link toko</h2>
                  <ShareLink />
                </section>
                {canStalls && (
                  <section aria-labelledby="lapak" className="flex flex-col gap-2">
                    <h2 id="lapak" className="text-base font-extrabold">Lapak</h2>
                    <StallsSection />
                  </section>
                )}
              </div>

              {canSettings && (
                <section aria-labelledby="pesanan" className="flex flex-col gap-2 lg:col-span-7">
                  <h2 id="pesanan" className="text-base font-extrabold">Pesanan dan jam buka</h2>
                  <SettingsForm />
                </section>
              )}
            </div>
          </div>
        )}

        {activeTab === 'keamanan' && canSettings && (
          <section aria-labelledby="diblokir" className="flex flex-col gap-2">
            <h2 id="diblokir" className="text-base font-extrabold">Keamanan pesanan</h2>
            <BlockedNumbersSection />
          </section>
        )}

        {activeTab === 'pembayaran' && canSettings && (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
            <section aria-labelledby="rekening" className="flex flex-col gap-2">
              <h2 id="rekening" className="text-base font-extrabold">Rekening toko</h2>
              <BankAccountSection />
            </section>
            <section aria-labelledby="qris-toko" className="flex flex-col gap-2">
              <h2 id="qris-toko" className="text-base font-extrabold">QRIS toko</h2>
              <QrisSection />
            </section>
          </div>
        )}

        {activeTab === 'whatsapp' && canSettings && (
          <section aria-labelledby="wa-lapak" className="flex flex-col gap-2">
            <h2 id="wa-lapak" className="text-base font-extrabold">WhatsApp lapak</h2>
            <WaSettingsSection />
          </section>
        )}

        {activeTab === 'printer' && (
          <section aria-labelledby="printer-struk" className="flex flex-col gap-2">
            <h2 id="printer-struk" className="text-base font-extrabold">Printer Struk</h2>
            <PrinterSettingsSection />
          </section>
        )}

        {activeTab === 'karyawan' && canStaff && (
          <section aria-labelledby="karyawan" className="flex flex-col gap-2">
            <h2 id="karyawan" className="text-base font-extrabold">Karyawan</h2>
            <StaffSection />
          </section>
        )}

        {activeTab === 'langganan' && canBilling && (
          <section aria-labelledby="langganan" className="flex flex-col gap-2">
            <h2 id="langganan" className="text-base font-extrabold">Langganan</h2>
            {store.parentStoreId ? (
              <p className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground shadow-card">
                Langganan diatur dari lapak utama Anda. Paketnya berlaku juga untuk lapak ini.
              </p>
            ) : (
              <BillingSection />
            )}
          </section>
        )}

        {activeTab === 'fitur' && (
          <section aria-label="Menu tambahan" className="overflow-hidden rounded-2xl border bg-card shadow-card">
            <div className="border-b bg-card px-5 py-4">
              <h2 className="text-base font-extrabold">Fitur &amp; Panduan</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Pintasan cepat untuk mengelola bon, kulakan, stok opname, dan panduan penggunaan.
              </p>
            </div>
            <ul className="grid grid-cols-1 divide-y sm:grid-cols-2 sm:divide-y-0">
              {shortcuts.map(({ href, label, description, icon: Icon }) => (
                <li key={href} className="sm:border-b sm:odd:border-r">
                  <Link
                    href={href}
                    className="flex min-h-18 items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <Icon aria-hidden className="size-4 shrink-0 text-primary-strong" />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold text-foreground">{label}</span>
                        <span className="block truncate text-xs text-muted-foreground">{description}</span>
                      </span>
                    </span>
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
