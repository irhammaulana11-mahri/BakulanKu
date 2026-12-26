'use client';

import { useEffect } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { StatusBlock } from '@/components/ui/status-block';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { isAccessLost } from './access';
import { PricesForm } from './plan-prices-form';
import { PlatformAccountForm } from './platform-account-form';

export function PlanPricesSettings({ onAccessLost }: { onAccessLost: (error: unknown) => void }) {
  const prices = useLoad(() => api.request('getPlanPrices'), 'plan-prices');
  const lost = isAccessLost(prices.error);
  useEffect(() => { if (lost) onAccessLost(prices.error); }, [lost, prices.error, onAccessLost]);

  if (prices.data) {
    return (
      <section aria-labelledby="harga-paket" className="flex flex-col gap-4">
        <h2 id="harga-paket" className="text-lg font-extrabold">Harga paket</h2>
        <PricesForm initial={prices.data} onAccessLost={onAccessLost} />
      </section>
    );
  }
  if (prices.error && !lost) return <ErrorBlock error={prices.error} onRetry={prices.reload} retrying={prices.loading} />;
  return <StatusBlock kind="loading" title="Memuat harga paket…" />;
}

export function PlatformAccountSettings({ onAccessLost }: { onAccessLost: (error: unknown) => void }) {
  const account = useLoad(() => api.request('getPlatformBankAccount'), 'platform-bank-account');
  const lost = isAccessLost(account.error);
  useEffect(() => { if (lost) onAccessLost(account.error); }, [lost, account.error, onAccessLost]);

  if (account.data) {
    return (
      <section aria-labelledby="rekening-platform" className="flex flex-col gap-4">
        <h2 id="rekening-platform" className="text-lg font-extrabold">Rekening penerima langganan</h2>
        <PlatformAccountForm initial={account.data} onAccessLost={onAccessLost} />
      </section>
    );
  }
  if (account.error && !lost) return <ErrorBlock error={account.error} onRetry={account.reload} retrying={account.loading} />;
  return <StatusBlock kind="loading" title="Memuat rekening penerima…" />;
}

export function BillingSettings({ onAccessLost }: { onAccessLost: (error: unknown) => void }) {
  return (
    <div className="space-y-8">
      <PlanPricesSettings onAccessLost={onAccessLost} />
      <PlatformAccountSettings onAccessLost={onAccessLost} />
    </div>
  );
}
