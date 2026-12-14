'use client';

import { PLAN_LABELS, formatRupiah } from '@bakulanku/shared';
import { Banknote, CheckCircle2, ChevronRight, Clock, Crown, ExternalLink, Eye, FileText, Search, Wallet, X, XCircle } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { formatTime } from '@/app/(admin)/admin/labels';
import { useAdminRefresh } from '@/components/admin/admin-shell';
import { AdminStatCard } from '@/components/admin/stat-card';
import { TablePagination, useClientPagination } from '@/components/admin/table-pagination';
import { AdminTabs, type AdminTabItem } from '@/components/admin/tabs';
import { useWide } from '@/components/admin/use-wide';
import { ErrorBlock } from '@/components/error-block';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import { PreviewDrawer } from '@/components/ui/preview-drawer';
import { StatusBlock } from '@/components/ui/status-block';
import { TextAreaField } from '@/components/ui/text-area-field';
import { api, errorMessage, type ResponseOf } from '@/lib/api';
import { REQUEST_STATUS_LABELS, adminProofUrl } from '@/lib/billing/plan-request';
import { ConfirmDialog } from './confirm-dialog';

type Item = ResponseOf<'adminListPlanRequests'>['items'][number];
type Filter = 'menunggu_review' | 'disetujui' | 'ditolak';

const REFUSAL_PRESETS = [
  'Nominal transfer kurang dari tarif paket.',
  'Bukti transfer tidak terbaca atau terpotong.',
  'Dana belum masuk ke rekening penerima.',
];

const CYCLE = { bulanan: 'Bulanan', tahunan: 'Tahunan' } as const;
const time = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'TK';
}

function statusTone(status: Item['status']): 'warning' | 'success' | 'neutral' {
  if (status === 'disetujui') return 'success';
  if (status === 'menunggu_review') return 'warning';
  return 'neutral';
}

/** The queue of plan requests: look at the proof, then approve (the plan changes) or refuse with a reason. */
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

  const activeProof = preview ? preview.item.proofs[preview.proofIndex] : undefined;
  const headClass = 'px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground';

  const queueHeader = (
    <div className="flex flex-col gap-3 border-b bg-card p-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center lg:min-w-0 lg:flex-1">
        <div className="relative w-full sm:max-w-sm">
          <label htmlFor="plan-request-search" className="sr-only">Cari permohonan</label>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            id="plan-request-search"
            type="search"
            autoComplete="off"
            placeholder="Cari nama toko atau paket…"
            title="Cari permohonan berdasarkan nama toko atau nama paket"
            value={q}
            onChange={(event) => {
              setQ(event.target.value);
              paged.setPage(1);
            }}
            className="h-12 w-full rounded-xl border border-border bg-surface/70 pr-10 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />
          {q && (
            <button
              type="button"
              onClick={() => {
                setQ('');
                paged.setPage(1);
              }}
              aria-label="Hapus pencarian"
              className="absolute top-1/2 right-2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground"
            >
              <X aria-hidden className="size-4" />
            </button>
          )}
        </div>

        <div className="sm:w-44">
          <label htmlFor="plan-request-filter" className="sr-only">Paket</label>
          <select
            id="plan-request-filter"
            title="Saring permohonan berdasarkan paket"
            value={planFilter}
            onChange={(event) => {
              setPlanFilter(event.target.value);
              paged.setPage(1);
            }}
            className="h-12 w-full cursor-pointer rounded-xl border border-border bg-surface/70 px-3 text-sm text-foreground focus:border-primary focus:outline-none"
          >
            <option value="semua">Semua paket</option>
            <option value="pedagang">{PLAN_LABELS.pedagang}</option>
            <option value="juragan">{PLAN_LABELS.juragan}</option>
          </select>
        </div>
      </div>

      <div className="overflow-x-auto pb-1 lg:pb-0">
        <AdminTabs
          ariaLabel="Status permohonan"
          value={filter}
          onChange={(next) => {
            setNotice('');
            setFilter(next);
            paged.setPage(1);
          }}
          items={tabs}
        />
      </div>
    </div>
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

  return (
    <div className="space-y-6">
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
            {paged.pageItems.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <caption className="sr-only">Daftar permohonan paket</caption>
                  <thead className="border-b bg-surface">
                    <tr>
                      <th scope="col" className={headClass}>Toko</th>
                      <th scope="col" className={headClass}>Paket &amp; Siklus</th>
                      <th scope="col" className={headClass}>Nominal</th>
                      <th scope="col" className={headClass}>Bukti</th>
                      <th scope="col" className={headClass}>Status</th>
                      <th scope="col" className={headClass}>Diajukan</th>
                      <th scope="col" className={`${headClass} text-right`}>Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {paged.pageItems.map((item) => (
                      <tr key={item.id} className="transition-colors hover:bg-surface/80">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3 font-bold">
                            <span
                              aria-hidden
                              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-extrabold text-primary-strong"
                            >
                              {initials(item.storeName)}
                            </span>
                            <span className="truncate">{item.storeName}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-sm font-semibold">
                          {PLAN_LABELS[item.plan]} · {CYCLE[item.cycle]}
                        </td>
                        <td className="px-4 py-3 text-sm font-extrabold tabular-nums text-primary-strong">
                          {formatRupiah(item.amount)}
                        </td>
                        <td className="px-4 py-3 text-sm text-muted-foreground">
                          {item.proofs.length} berkas
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={statusTone(item.status)}>{REQUEST_STATUS_LABELS[item.status]}</Badge>
                        </td>
                        <td className="px-4 py-3 text-xs tabular-nums text-muted-foreground">
                          {time.format(new Date(item.createdAt))} WIB
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => {
                                setActionError('');
                                setReason('');
                                setPreview({ item, proofIndex: 0, rejecting: false });
                              }}
                              className="gap-1.5 border border-border bg-card text-xs text-foreground hover:bg-surface"
                            >
                              <Eye className="size-3.5 text-primary-strong" aria-hidden="true" />
                              Periksa
                            </Button>
                            {item.status === 'menunggu_review' && (
                              <Button
                                type="button"
                                onClick={() => { setActionError(''); setApproving(item); }}
                                className="gap-1.5 text-xs"
                              >
                                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                                Setujui
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {statusBlocks}
            {pagination}
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
            {queueHeader}
            {paged.pageItems.length > 0 && (
              <ul className="divide-y">
                {paged.pageItems.map((item) => (
                  <li key={item.id} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-extrabold text-foreground">{item.storeName}</p>
                        <p className="text-xs text-muted-foreground">
                          {PLAN_LABELS[item.plan]} · {CYCLE[item.cycle]} · <strong className="tabular-nums text-primary-strong">{formatRupiah(item.amount)}</strong>
                        </p>
                      </div>
                      <Badge tone={statusTone(item.status)}>{REQUEST_STATUS_LABELS[item.status]}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Diajukan {time.format(new Date(item.createdAt))} WIB
                    </p>
                    {item.status === 'ditolak' && item.refusalReason && (
                      <p className="rounded-xl bg-surface px-3 py-2 text-xs text-muted-foreground">
                        Alasan: {item.refusalReason}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setActionError('');
                          setReason('');
                          setPreview({ item, proofIndex: 0, rejecting: false });
                        }}
                        className="flex-1 gap-1.5 border border-border bg-card text-xs text-foreground hover:bg-surface"
                      >
                        <Eye className="size-3.5 text-primary-strong" aria-hidden="true" />
                        Periksa bukti
                        <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
                      </Button>
                      {item.status === 'menunggu_review' && (
                        <Button
                          type="button"
                          onClick={() => { setActionError(''); setApproving(item); }}
                          className="flex-1 gap-1.5 text-xs"
                        >
                          <CheckCircle2 className="size-3.5" aria-hidden="true" />
                          Setujui
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {statusBlocks}
            {pagination}
          </div>
        )}
      </section>

      <PreviewDrawer
        open={preview !== undefined}
        onOpenChange={(open) => !open && !busy && setPreview(undefined)}
        title={preview
          ? preview.rejecting
            ? `Tolak permohonan ${preview.item.storeName}`
            : `Bukti Transfer · ${preview.item.storeName}`
          : 'Bukti Transfer'}
        subtitle={preview
          ? preview.rejecting
            ? 'Alasan penolakan akan dikirimkan kepada pedagang melalui WhatsApp.'
            : `Paket ${PLAN_LABELS[preview.item.plan]} (${CYCLE[preview.item.cycle]}) · ${formatRupiah(preview.item.amount)}`
          : undefined}
        footer={preview && preview.item.status === 'menunggu_review' ? (
          preview.rejecting ? (
            <div className="grid w-full grid-cols-2 gap-2.5">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setActionError('');
                  setPreview({ ...preview, rejecting: false });
                }}
                className="border border-border bg-card text-foreground hover:bg-surface"
              >
                Kembali
              </Button>
              <Button
                type="submit"
                form="refuse-plan-request-form"
                variant="destructive"
                loading={busy}
                disabled={reason.trim().length < 5}
              >
                Tolak permohonan
              </Button>
            </div>
          ) : (
            <div className="grid w-full grid-cols-2 gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setActionError('');
                  setReason('');
                  setPreview({ ...preview, rejecting: true });
                }}
                className="border border-border bg-card text-destructive hover:bg-surface"
              >
                <XCircle aria-hidden className="size-4" />
                Tolak
              </Button>
              <Button
                type="button"
                onClick={() => {
                  const target = preview.item;
                  setPreview(undefined);
                  setActionError('');
                  setApproving(target);
                }}
              >
                <CheckCircle2 aria-hidden className="size-4" />
                Setujui
              </Button>
            </div>
          )
        ) : undefined}
      >
        {preview && preview.rejecting ? (
          <form id="refuse-plan-request-form" onSubmit={handleRefuseSubmit} noValidate className="flex flex-col gap-4">
            <div className="space-y-2">
              <p className="text-xs font-bold text-muted-foreground">Pilih alasan cepat (opsional)</p>
              <div className="flex flex-wrap gap-2">
                {REFUSAL_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setReason(preset)}
                    className="min-h-10 cursor-pointer rounded-xl border border-border bg-surface/60 px-3 py-1.5 text-left text-xs font-semibold text-foreground transition-colors hover:bg-surface"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <TextAreaField
              label="Alasan penolakan"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={300}
              hint="Minimal 5 huruf. Contoh: Nominal transfer kurang dari harga paket."
            />

            <FormError message={actionError || undefined} />
          </form>
        ) : preview && activeProof ? (
          <div className="space-y-4">
            {preview.item.proofs.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {preview.item.proofs.map((proof, idx) => (
                  <Button
                    key={proof.id}
                    type="button"
                    variant={idx === preview.proofIndex ? 'default' : 'outline'}
                    onClick={() => setPreview({ ...preview, proofIndex: idx })}
                    className={idx === preview.proofIndex ? '' : 'border border-border bg-card text-foreground hover:bg-surface'}
                  >
                    <FileText aria-hidden className="size-4" />
                    Bukti {idx + 1}
                  </Button>
                ))}
              </div>
            )}

            <div className="overflow-hidden rounded-2xl border bg-surface/50 p-2">
              {activeProof.contentType === 'application/pdf' ? (
                <div className="flex flex-col items-center gap-3 p-6 text-center">
                  <FileText className="size-10 text-primary-strong" aria-hidden="true" />
                  <p className="text-sm font-bold text-foreground">Dokumen PDF</p>
                  <Button asChild variant="outline" className="border border-border bg-card text-foreground hover:bg-surface">
                    <a href={adminProofUrl(preview.item.id, activeProof.id)} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="size-4" aria-hidden="true" />
                      Buka PDF di tab baru
                    </a>
                  </Button>
                </div>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- authenticated admin proof endpoint
                <img
                  src={adminProofUrl(preview.item.id, activeProof.id)}
                  alt={`Bukti transfer ${preview.item.storeName}`}
                  className="max-h-[60vh] w-full rounded-xl object-contain"
                />
              )}
            </div>

            <div className="flex justify-end">
              <Button asChild variant="ghost" className="gap-1.5 text-xs text-muted-foreground hover:text-foreground">
                <a href={adminProofUrl(preview.item.id, activeProof.id)} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                  Buka ukuran penuh
                </a>
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Belum ada bukti transfer yang diunggah.</p>
        )}
      </PreviewDrawer>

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
