'use client';

import { Calculator, ClipboardList, Scale, ShoppingBag } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { useMerchantStore } from '../merchant-store';

/** Permission-gated quick links below the dashboard KPI cards. */
export function DashboardQuickActions() {
  const { store } = useMerchantStore();
  const canCashier = store.permissions.includes('kasir.transaksi');
  const canOrders = store.permissions.includes('pesanan.lihat');
  const canPrices = store.permissions.includes('produk.ubah');
  const canPickup = store.permissions.includes('pesanan.proses');

  if (!canCashier && !canOrders && !canPrices && !canPickup) return null;

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      {canCashier && (
        <Button asChild className="min-h-12 gap-2 px-4 text-sm font-bold shadow-xs">
          <Link href="/pedagang/kasir">
            <Calculator aria-hidden className="size-4" />
            Buka Kasir
          </Link>
        </Button>
      )}
      {canOrders && (
        <Button asChild variant="outline" className="min-h-12 gap-2 border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-surface">
          <Link href="/pedagang/pesanan">
            <ClipboardList aria-hidden className="size-4 text-primary-strong" />
            Cek Pesanan
          </Link>
        </Button>
      )}
      {canPrices && (
        <Button asChild variant="outline" className="min-h-12 gap-2 border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-surface">
          <Link href="/pedagang/produk/harga">
            <Scale aria-hidden className="size-4 text-primary-strong" />
            Harga Hari Ini
          </Link>
        </Button>
      )}
      {canPickup && (
        <Button asChild variant="outline" className="min-h-12 gap-2 border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-surface">
          <Link href="/pedagang/pesanan/ambil">
            <ShoppingBag aria-hidden className="size-4 text-primary-strong" />
            Ambil Pesanan
          </Link>
        </Button>
      )}
    </div>
  );
}
