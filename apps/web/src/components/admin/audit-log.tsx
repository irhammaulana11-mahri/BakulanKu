'use client';

import { AUDIT_CATEGORIES, AUDIT_RESULTS } from '@bakulanku/shared';
import { CheckCircle2, ShieldAlert, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Badge } from '@/components/ui/badge';
import { SearchDropdown } from '@/components/ui/search-dropdown';
import { StatusBlock } from '@/components/ui/status-block';
import { TextField } from '@/components/ui/text-field';
import { api, type ResponseOf } from '@/lib/api';
import { formatTime } from '@/app/(admin)/admin/labels';
import { link, usePagedList } from './directory';
import { AdminStatCard } from './stat-card';
import { TablePagination, useClientPagination } from './table-pagination';
import { useWide } from './use-wide';

type Entry = ResponseOf<'listAdminAudit'>['items'][number];
type Category = (typeof AUDIT_CATEGORIES)[number];
type Result = (typeof AUDIT_RESULTS)[number];

const CATEGORY_LABEL: Record<Category, string> = {
  akun: 'Akun', keuangan: 'Keuangan', akses_support: 'Akses bantuan', tagihan: 'Tagihan', pengaturan: 'Pengaturan',
};
const RESULT_LABEL: Record<Result, string> = { berhasil: 'Berhasil', ditolak: 'Ditolak' };

const ROLE_LABEL: Record<string, string> = {
  admin_platform: 'admin', koordinator_pasar: 'koordinator', pemilik: 'pemilik', karyawan: 'karyawan', pembeli: 'pembeli',
};

function Actor({ entry }: { entry: Entry }) {
  if (!entry.actor) return <>Sistem</>;
  return <>{entry.actor.name} <span className="text-sm text-muted-foreground">({ROLE_LABEL[entry.actor.role] ?? entry.actor.role})</span></>;
}

function Where({ entry }: { entry: Entry }) {
  return entry.store
    ? <Link href={`/admin/toko/${entry.store.id}`} className={link}>{entry.store.name}</Link>
    : <span className="text-muted-foreground">-</span>;
}

function ResultBadge({ result }: { result: Result }) {
  return <Badge tone={result === 'berhasil' ? 'success' : 'warning'}>{RESULT_LABEL[result]}</Badge>;
}

/** Read only. The API leaves out the detail, phone numbers and the reason of finance entries; nothing is added here. */
export function AuditLog({ storeId, onAccessLost }: { storeId?: string; onAccessLost: (error: unknown) => void }) {
  const wide = useWide();
  const [category, setCategory] = useState('');
  const [result, setResult] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const rangeError = from && to && from > to ? 'Tanggal awal harus sebelum tanggal akhir.' : undefined;

  const list = usePagedList<Entry>(
    async (cursor) => {
      // A wrong range is shown under the fields instead of being sent.
      if (rangeError) return { items: [], nextCursor: null };
      return api.request('listAdminAudit', {
        query: {
          cursor, storeId,
          category: (category || undefined) as Category | undefined,
          result: (result || undefined) as Result | undefined,
          from: from || undefined, to: to || undefined,
        },
      });
    },
    `${storeId}|${category}|${result}|${from}|${to}`,
    onAccessLost,
  );

  const paged = useClientPagination(list.items, 10);
  const okCount = list.items.filter((e) => e.result === 'berhasil').length;
  const failCount = list.items.filter((e) => e.result === 'ditolak').length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <AdminStatCard icon={ShieldAlert} label="Catatan dimuat" value={list.items.length} hint="Sesuai filter waktu" tone="primary" />
        <AdminStatCard icon={CheckCircle2} label="Berhasil" value={okCount} hint="Aksi diizinkan" tone="success" />
        <AdminStatCard icon={XCircle} label="Ditolak" value={failCount} hint="Percobaan ditolak" tone={failCount > 0 ? 'warning' : 'neutral'} />
      </div>

      {storeId && (
        <p className="flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-3.5 shadow-card">
          <span className="font-semibold">Hanya satu toko.</span>
          <Link href={`/admin/toko/${storeId}`} className={link}>Buka tokonya</Link>
          <Link href="/admin/audit" className={link}>Tampilkan semua</Link>
        </p>
      )}
      <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
        <div className="border-b bg-card p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <SearchDropdown
              label="Kategori"
              value={category}
              onChange={(val) => { setCategory(val); paged.setPage(1); }}
              placeholder="Semua"
              searchPlaceholder="Cari kategori…"
              options={[
                { value: '', label: 'Semua' },
                ...AUDIT_CATEGORIES.map((value) => ({ value, label: CATEGORY_LABEL[value] })),
              ]}
            />
            <SearchDropdown
              label="Hasil"
              value={result}
              onChange={(val) => { setResult(val); paged.setPage(1); }}
              placeholder="Semua"
              searchPlaceholder="Cari hasil…"
              options={[
                { value: '', label: 'Semua' },
                ...AUDIT_RESULTS.map((value) => ({ value, label: RESULT_LABEL[value] })),
              ]}
            />
            <TextField subtle label="Dari tanggal" type="date" value={from} onChange={(event) => { setFrom(event.target.value); paged.setPage(1); }} />
            <TextField subtle label="Sampai tanggal" type="date" value={to} error={rangeError} onChange={(event) => { setTo(event.target.value); paged.setPage(1); }} />
          </div>
          <p className="mt-2.5 text-xs text-muted-foreground">Tanggal menurut WIB. Nominal uang, nomor HP, dan alasan catatan keuangan tidak ditampilkan.</p>
        </div>

        {wide ? paged.pageItems.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <caption className="sr-only">Catatan audit</caption>
              <thead className="border-b bg-surface"><tr>
                {['Waktu', 'Pelaku', 'Tindakan', 'Kategori', 'Hasil', 'Toko', 'Keterangan'].map((name) => (
                  <th key={name} scope="col" className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">{name}</th>
                ))}
              </tr></thead>
              <tbody className="divide-y">
                {paged.pageItems.map((entry) => (
                  <tr key={entry.id} className="align-top transition-colors hover:bg-surface/80">
                    <td className="px-4 py-3 text-sm whitespace-nowrap tabular-nums text-muted-foreground">{formatTime(entry.at)}</td>
                    <td className="px-4 py-3"><Actor entry={entry} /></td>
                    <td className="min-w-52 px-4 py-3 break-words">{entry.action}</td>
                    <td className="px-4 py-3">{CATEGORY_LABEL[entry.category]}</td>
                    <td className="px-4 py-3"><ResultBadge result={entry.result} /></td>
                    <td className="px-4 py-1"><Where entry={entry} /></td>
                    <td className="px-4 py-3 text-sm break-words">
                      {entry.reason ?? (entry.ticketNumber ? '' : '-')}
                      {entry.ticketNumber ? <span className="block text-muted-foreground">Tiket {entry.ticketNumber}</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ul className="divide-y">
            {paged.pageItems.map((entry) => (
              <li key={entry.id} className="p-4">
                <p className="text-sm text-muted-foreground">{formatTime(entry.at)}</p>
                <p className="font-bold break-words">{entry.action}</p>
                <p><Actor entry={entry} /></p>
                <p className="mt-1.5 flex flex-wrap items-center gap-2">
                  <Badge>{CATEGORY_LABEL[entry.category]}</Badge>
                  <ResultBadge result={entry.result} />
                </p>
                {entry.store && <p className="mt-1"><Where entry={entry} /></p>}
                {entry.reason && <p className="mt-1 text-sm break-words">{entry.reason}</p>}
                {entry.ticketNumber && <p className="text-sm text-muted-foreground">Tiket {entry.ticketNumber}</p>}
              </li>
            ))}
          </ul>
        )}
        {!rangeError && (
          <>
            {list.loading && list.items.length === 0 && <div className="p-4"><StatusBlock kind="loading" title="Memuat catatan…" /></div>}
            {!list.loading && list.error === undefined && list.items.length === 0 && <div className="p-4"><StatusBlock kind="empty" title="Belum ada catatan yang cocok." /></div>}
            {list.error !== undefined && <div className="p-4"><ErrorBlock error={list.error} onRetry={list.retry} retrying={list.loading} /></div>}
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
              hasMoreServer={Boolean(list.cursor && list.error === undefined)}
              loadingMore={list.loading}
              onLoadMoreServer={list.more}
            />
          </>
        )}
      </div>
    </div>
  );
}
