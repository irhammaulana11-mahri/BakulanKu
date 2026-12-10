'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useMerchantStore } from '../merchant-store';
import { PageHeader } from '../page-header';
import { BankAccountSection } from './bank-account';
import { BillingSection } from './billing';
import { QrisSection } from './qris';
import { SettingsForm } from './settings-form';
import { ShareLink } from './share-link';
import { SignOut } from './sign-out';
import { StaffSection } from './staff';
import { StallsSection } from './stalls';
import { WaSettingsSection } from './wa-settings';

const LINKS = [
  { href: '/pedagang/mulai', label: 'Panduan mulai' },
  { href: '/bantuan', label: 'Bantuan' },
];

export function MoreScreen() {
  const { store, stalls } = useMerchantStore();
  return (
    <main className="mx-auto max-w-md px-4 pb-24">
      <PageHeader title="Lainnya" subtitle={store.name} />
      <div className="flex flex-col gap-5">
        {(stalls.length > 1 || store.permissions.includes('lapak.kelola')) && (
          <section aria-labelledby="lapak" className="flex flex-col gap-2">
            <h2 id="lapak" className="text-lg font-extrabold">Lapak</h2>
            <StallsSection />
          </section>
        )}
        <section aria-labelledby="link" className="flex flex-col gap-2">
          <h2 id="link" className="text-lg font-extrabold">Link toko</h2>
          <ShareLink />
        </section>
        {/* Hidden from staff; the API refuses them anyway. */}
        {store.permissions.includes('toko.pengaturan') && (
          <section aria-labelledby="pesanan" className="flex flex-col gap-2">
            <h2 id="pesanan" className="text-lg font-extrabold">Pesanan dan jam buka</h2>
            <SettingsForm />
          </section>
        )}
        {store.permissions.includes('toko.pengaturan') && (
          <section aria-labelledby="rekening" className="flex flex-col gap-2">
            <h2 id="rekening" className="text-lg font-extrabold">Rekening toko</h2>
            <BankAccountSection />
          </section>
        )}
        {store.permissions.includes('toko.pengaturan') && (
          <section aria-labelledby="qris-toko" className="flex flex-col gap-2">
            <h2 id="qris-toko" className="text-lg font-extrabold">QRIS toko</h2>
            <QrisSection />
          </section>
        )}
        {store.permissions.includes('toko.pengaturan') && (
          <section aria-labelledby="wa-lapak" className="flex flex-col gap-2">
            <h2 id="wa-lapak" className="text-lg font-extrabold">WhatsApp lapak</h2>
            <WaSettingsSection />
          </section>
        )}
        {store.permissions.includes('karyawan.kelola') && (
          <section aria-labelledby="karyawan" className="flex flex-col gap-2">
            <h2 id="karyawan" className="text-lg font-extrabold">Karyawan</h2>
            <StaffSection />
          </section>
        )}
        {store.permissions.includes('langganan.kelola') && (
          <section aria-labelledby="langganan" className="flex flex-col gap-2">
            <h2 id="langganan" className="text-lg font-extrabold">Langganan</h2>
            {store.parentStoreId ? <p className="text-sm text-muted-foreground">Langganan diatur dari lapak utama Anda. Paketnya berlaku juga untuk lapak ini.</p> : <BillingSection />}
          </section>
        )}
        <ul className="flex flex-col gap-2">
          {[...(store.permissions.includes('bon.lihat') ? [{ href: '/pedagang/bon', label: 'Bon pelanggan' }] : []), ...(store.permissions.includes('kulakan.catat') ? [{ href: '/pedagang/kulakan', label: 'Kulakan' }] : []), ...(store.permissions.includes('stok.opname') ? [{ href: '/pedagang/opname', label: 'Stok opname' }] : []), ...LINKS].map(({ href, label }) => (
            <li key={href}>
              <Link href={href} className="flex min-h-14 items-center justify-between rounded-lg border bg-card px-3 font-bold focus-visible:outline-2 focus-visible:outline-ring">
                {label}<ChevronRight aria-hidden className="size-5 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
        <SignOut />
      </div>
    </main>
  );
}
