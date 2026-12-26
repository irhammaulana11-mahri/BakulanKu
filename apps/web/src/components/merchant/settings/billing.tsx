'use client';

import { PLAN_GRACE_DAYS, PLAN_LABELS, effectivePlan, graceEndsAt } from '@bakulanku/shared';
import { CalendarClock, Clock, Crown } from 'lucide-react';
import { useState } from 'react';
import { AdminStatCard } from '@/components/admin/stat-card';
import { useClientPagination } from '@/components/admin/table-pagination';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { StatusBlock } from '@/components/ui/status-block';
import { api } from '@/lib/api';
import { storePlan } from '@/lib/merchant/access';
import { useLoad } from '@/lib/use-load';
import { useMerchantStore } from '../merchant-store';
import { PlanRequestsSection } from './plan-requests';
import { type Billing, type InvoiceItem, CYCLE_LABELS, dateOnly } from './billing-shared';
import { InvoicePreviewDrawer } from './billing-invoice-drawer';
import { TransferTo } from './billing-transfer-to';
import { BillingPlanStatus } from './billing-plan-status';
import { BillingInvoiceList } from './billing-invoice-list';

function View({ data }: { data: Billing }) {
  const { store } = useMerchantStore();
  const wide = useWide();
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceItem | null>(null);
  const pagedInvoices = useClientPagination(data.invoices, 10);

  const planState = storePlan(store);
  const now = new Date();
  const activePlan = effectivePlan(planState, now);
  const periodEnd = data.periodEndsAt ? new Date(data.periodEndsAt) : null;
  const graceEnd = periodEnd ? graceEndsAt(periodEnd) : null;
  const trialEnd = planState.trialEndsAt;

  const isTrialing = trialEnd != null && trialEnd > now && data.plan === 'pemula';
  const isLapsed = data.plan !== 'pemula' && graceEnd !== null && now >= graceEnd;
  const isInGrace = data.plan !== 'pemula' && periodEnd !== null && now >= periodEnd && !isLapsed;

  const statusTone = isLapsed ? 'warning' : isInGrace ? 'warning' : 'success';
  const statusLabel = isLapsed
    ? 'Masa berlaku habis'
    : isInGrace
      ? 'Masa tenggang'
      : isTrialing
        ? 'Masa uji coba'
        : 'Aktif';

  const validUntilText = isTrialing && trialEnd
    ? dateOnly.format(trialEnd)
    : periodEnd
      ? dateOnly.format(periodEnd)
      : 'Tanpa batas';

  const graceUntilText = data.plan !== 'pemula' && graceEnd
    ? dateOnly.format(graceEnd)
    : '-';

  const unpaid = data.invoices.filter((invoice) => invoice.status === 'belum_dibayar');

  return (
    <div className="space-y-5">
      {/* Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <AdminStatCard
          icon={Crown}
          label="Paket berlaku"
          value={PLAN_LABELS[activePlan]}
          hint={
            isLapsed
              ? `Paket ${PLAN_LABELS[data.plan]} diturunkan ke Pemula`
              : isTrialing
                ? 'Uji coba fitur Pedagang'
                : data.plan === 'pemula'
                  ? 'Paket gratis'
                  : `Siklus ${CYCLE_LABELS[data.cycle]}`
          }
          tone={isLapsed ? 'warning' : 'primary'}
        />
        <AdminStatCard
          icon={CalendarClock}
          label="Berlaku sampai"
          value={validUntilText}
          hint={
            isTrialing
              ? 'Akhir masa uji coba'
              : periodEnd
                ? 'Akhir periode aktif'
                : 'Paket Pemula aktif selamanya'
          }
          tone={isInGrace || isLapsed ? 'warning' : 'success'}
        />
        <AdminStatCard
          icon={Clock}
          label="Batas masa tenggang"
          value={graceUntilText}
          hint={
            data.plan !== 'pemula' && graceEnd
              ? `${PLAN_GRACE_DAYS} hari setelah masa aktif berakhir`
              : 'Khusus paket berbayar'
          }
          tone={isInGrace ? 'warning' : 'neutral'}
        />
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left: Active Plan, Rules & Payment Instruction */}
        <div className="space-y-5 lg:col-span-5">
          <BillingPlanStatus
            data={data}
            activePlan={activePlan}
            statusTone={statusTone}
            statusLabel={statusLabel}
            validUntilText={validUntilText}
            graceUntilText={graceUntilText}
            isInGrace={isInGrace}
            isLapsed={isLapsed}
          />

          {unpaid.length > 0 && (
            data.payTo ? (
              <TransferTo account={data.payTo} />
            ) : (
              <p className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground shadow-card">
                Ada tagihan yang belum dibayar, tetapi rekening tujuan transfer belum diisi admin. Hubungi bantuan.
              </p>
            )
          )}
        </div>

        {/* Right: Invoices */}
        <div className="overflow-hidden rounded-2xl border bg-card shadow-card lg:col-span-7">
          <div className="border-b bg-card px-5 py-4">
            <h3 className="text-base font-extrabold">Riwayat Tagihan</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Daftar tagihan perpanjangan dan perubahan paket lapak Anda.
            </p>
          </div>

          <BillingInvoiceList invoices={data.invoices} wide={wide} paged={pagedInvoices} onSelect={setSelectedInvoice} />
        </div>
      </div>

      <InvoicePreviewDrawer
        invoice={selectedInvoice}
        payTo={data.payTo}
        onClose={() => setSelectedInvoice(null)}
      />
    </div>
  );
}

export function BillingSection() {
  const { store } = useMerchantStore();
  const billing = useLoad((signal) => api.request('getMerchantBilling', { params: { storeId: store.storeId }, signal }), store.storeId);
  if (billing.data) {
    return (
      <div className="space-y-6">
        <View key={store.storeId} data={billing.data} />
        <PlanRequestsSection />
      </div>
    );
  }
  if (billing.error) return <ErrorBlock error={billing.error} onRetry={billing.reload} retrying={billing.loading} />;
  return <StatusBlock kind="loading" title="Memuat langganan…" />;
}
