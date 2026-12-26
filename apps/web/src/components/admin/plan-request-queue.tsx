'use client';

import { PLAN_LABELS, formatRupiah } from '@bakulanku/shared';
import { Banknote, Clock, Crown, Wallet } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { formatTime } from '@/app/(admin)/admin/labels';
import { useAdminRefresh } from '@/components/admin/admin-shell';
import { AdminStatCard } from '@/components/admin/stat-card';
import { TablePagination, useClientPagination } from '@/components/admin/table-pagination';
import { type AdminTabItem } from '@/components/admin/tabs';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { StatusBlock } from '@/components/ui/status-block';
import { api, errorMessage } from '@/lib/api';
import { ConfirmDialog } from './confirm-dialog';
import { type Item, type Filter, CYCLE, time } from './plan-request-shared';
import { PlanRequestToolbar } from './plan-request-toolbar';
import { PlanRequestTable } from './plan-request-table';
import { PlanRequestCards } from './plan-request-cards';
import { PlanRequestDrawer } from './plan-request-drawer';

export function PlanRequestQueue({ onAccessLost }: { onAccessLost: (error: unknown) => void }) {
  const [filter, setFilter] = useState<Filter>('menunggu_review');
  const [q, setQ] = useState('');
  const [planFilter, setPlanFilter] = useState<string>('semua');
  const [items, setItems] = useState<Item[]>();
  const [pending, setPending] = useState(0);
  const [lastUpdated, setLastUpdated] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState('');
  const [preview, setPreview] = useState<{ item: Item; proofIndex: number; rejecting?: boolean }>();
  const [approving, setApproving] = useState<Item>();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const wide = useWide();

  const load = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      const data = await api.request('adminListPlanRequests', { query: { status: filter } });
      setItems(data.items);
      setPending(data.pending);
      setLastUpdated(new Date().toISOString());
    } catch (failure) {
      setError(failure);
      onAccessLost(failure);
    } finally {
      setLoading(false);
    }
  }, [filter, onAccessLost]);
  useEffect(() => { setItems(undefined); void load(); }, [load]);

  const filteredItems = useMemo(() => {
    if (!items) return [];
    const query = q.trim().toLowerCase();
    return items.filter((item) => {
      if (planFilter !== 'semua' && item.plan !== planFilter) return false;
      if (!query) return true;
      return item.storeName.toLowerCase().includes(query) || PLAN_LABELS[item.plan].toLowerCase().includes(query);
    });
  }, [items, q, planFilter]);

  const totalDisplayedAmount = useMemo(
    () => filteredItems.reduce((sum, item) => sum + item.amount, 0),
    [filteredItems],
  );

  const paged = useClientPagination(filteredItems, 10);

  async function decide(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    setActionError('');
    try {
      await work();
      setPreview(undefined);
      setApproving(undefined);
      setReason('');
      setNotice(done);
      await load();
    } catch (failure) {
      setActionError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  function handleRefuseSubmit(event: FormEvent) {
    event.preventDefault();
    if (!preview || reason.trim().length < 5 || busy) return;
    void decide(
      () => api.request('adminRefusePlanRequest', { params: { requestId: preview.item.id }, body: { reason: reason.trim() } }),
      'Permohonan ditolak. Pedagang diberi kabar lewat WhatsApp.',
    );
  }

  useAdminRefresh({
    onRefresh: () => void load(),
    loading,
    note: lastUpdated
      ? `Diperbarui ${formatTime(lastUpdated)} · Pilih permohonan untuk memeriksa bukti transfer`
      : undefined,
  });

  const tabs: AdminTabItem<Filter>[] = [
    { id: 'menunggu_review', label: 'Perlu diperiksa', badge: pending > 0 ? pending : undefined },
    { id: 'disetujui', label: 'Disetujui' },
    { id: 'ditolak', label: 'Ditolak' },
  ];

  const inspect = (item: Item) => {
    setActionError('');
    setReason('');
    setPreview({ item, proofIndex: 0, rejecting: false });
  };
  const approve = (item: Item) => {
    setActionError('');
    setApproving(item);
  };

  const queueHeader = (
    <PlanRequestToolbar
      q={q}
      onSearch={(value) => {
        setQ(value);
        paged.setPage(1);
      }}
      planFilter={planFilter}
      onPlanFilter={(value) => {
        setPlanFilter(value);
        paged.setPage(1);
      }}
      filter={filter}
      onFilter={(next) => {
        setNotice('');
        setFilter(next);
        paged.setPage(1);
      }}
      tabs={tabs}
    />
  );

  const statusBlocks = (
    <>
      {loading && !items && <div className="p-4"><StatusBlock kind="loading" title="Memuat permohonan…" /></div>}
      {!loading && error === undefined && items && items.length === 0 && (
        <div className="p-4"><StatusBlock kind="empty" title="Belum ada permohonan di sini." description="Permohonan paket dari pedagang akan muncul di sini." /></div>
      )}
      {!loading && error === undefined && items && items.length > 0 && filteredItems.length === 0 && (
        <div className="p-4"><StatusBlock kind="empty" title="Permohonan tidak ditemukan" description="Coba kata pencarian yang lain." /></div>
      )}
      {error !== undefined && <div className="p-4"><ErrorBlock error={error} onRetry={() => void load()} /></div>}
    </>
  );

  const pagination = (
    <TablePagination
      embedded
      page={paged.page}
      pageSize={paged.pageSize}
      totalPages={paged.totalPages}
      totalItems={paged.totalItems}
      startIndex={paged.startIndex}
      endIndex={paged.endIndex}
      onPageChange={paged.setPage}
      onPageSizeChange={paged.setPageSize}
    />
  );

  return (    <div className="space-y-6">
      {/* 4 KPI Metric Widgets */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStatCard
          icon={Clock}
          label="Perlu diperiksa"
          value={pending}
          hint="Menunggu pemeriksaan bukti"
          tone={pending > 0 ? 'warning' : 'success'}
        />
        <AdminStatCard
          icon={Wallet}
          label="Ditampilkan"
          value={items ? filteredItems.length : '—'}
          hint={filter === 'menunggu_review' ? 'Permohonan aktif' : filter === 'disetujui' ? 'Sudah disetujui' : 'Sudah ditolak'}
          tone="primary"
        />
        <AdminStatCard
          icon={Banknote}
          label="Total nominal"
          value={items ? formatRupiah(totalDisplayedAmount) : '—'}
          hint="Akumulasi pada tab ini"
          tone="success"
        />
        <AdminStatCard
          icon={Crown}
          label="Status antrean"
          value={pending > 0 ? 'Ada antrean' : 'Bersih'}
          hint={lastUpdated ? `Update ${time.format(new Date(lastUpdated))}` : 'Memuat data…'}
          tone="neutral"
        />
      </div>

      {/* Unified Queue Card */}
      <section aria-label="Daftar Permohonan Paket" className="space-y-4">
        <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

        {wide ? (
          <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
            {queueHeader}
            {paged.pageItems.length > 0 && <PlanRequestTable items={paged.pageItems} onInspect={inspect} onApprove={approve} />}
            {statusBlocks}
            {pagination}
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
            {queueHeader}
            {paged.pageItems.length > 0 && <PlanRequestCards items={paged.pageItems} onInspect={inspect} onApprove={approve} />}
            {statusBlocks}
            {pagination}
          </div>
        )}
      </section>

      <PlanRequestDrawer
        preview={preview}
        onPreviewChange={setPreview}
        busy={busy}
        reason={reason}
        onReasonChange={setReason}
        actionError={actionError}
        onClearError={() => setActionError('')}
        onRefuseSubmit={handleRefuseSubmit}
        onApprove={(item) => setApproving(item)}
      />

      <ConfirmDialog
        open={approving !== undefined}
        loading={busy}
        title="Setujui permohonan ini?"
        description={approving ? `Pastikan uang ${formatRupiah(approving.amount)} dari ${approving.storeName} sudah masuk ke rekening. Paket toko akan berubah ke ${PLAN_LABELS[approving.plan]} (${CYCLE[approving.cycle].toLowerCase()}) dan tagihan dicatat lunas.${actionError ? ` ${actionError}` : ''}` : ''}
        confirmLabel="Ya, setujui"
        onConfirm={() => approving && void decide(() => api.request('adminApprovePlanRequest', { params: { requestId: approving.id } }), 'Permohonan disetujui. Pedagang diberi kabar lewat WhatsApp.')}
        onCancel={() => setApproving(undefined)}
      />
    </div>
  );
}
