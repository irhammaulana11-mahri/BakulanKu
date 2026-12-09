'use client';

import { AUDIT_CATEGORIES, AUDIT_RESULTS } from '@bakulanku/shared';
import Link from 'next/link';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { SelectField } from '@/components/ui/select-field';
import { TextField } from '@/components/ui/text-field';
import { api, type ResponseOf } from '@/lib/api';
import { formatTime } from '@/app/(admin)/admin/labels';
import { ListFooter, head, link, usePagedList } from './directory';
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

  return (
    <>
      {storeId && (
        <p className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3">
          <span className="font-semibold">Hanya satu toko.</span>
          <Link href={`/admin/toko/${storeId}`} className={link}>Buka tokonya</Link>
          <Link href="/admin/audit" className={link}>Tampilkan semua</Link>
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SelectField label="Kategori" value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="">Semua</option>
          {AUDIT_CATEGORIES.map((value) => <option key={value} value={value}>{CATEGORY_LABEL[value]}</option>)}
        </SelectField>
        <SelectField label="Hasil" value={result} onChange={(event) => setResult(event.target.value)}>
          <option value="">Semua</option>
          {AUDIT_RESULTS.map((value) => <option key={value} value={value}>{RESULT_LABEL[value]}</option>)}
        </SelectField>
        <TextField label="Dari tanggal" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        <TextField label="Sampai tanggal" type="date" value={to} error={rangeError} onChange={(event) => setTo(event.target.value)} />
      </div>
      <p className="mt-2 text-sm text-muted-foreground">Tanggal menurut WIB. Nominal uang, nomor HP, dan alasan catatan keuangan tidak ditampilkan.</p>

      {wide ? list.items.length > 0 && (
        <div className="mt-4 overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-left">
            <caption className="sr-only">Catatan audit</caption>
            <thead className="border-b"><tr>
              {['Waktu', 'Pelaku', 'Tindakan', 'Kategori', 'Hasil', 'Toko', 'Keterangan'].map((name) => <th key={name} scope="col" className={head}>{name}</th>)}
            </tr></thead>
            <tbody className="divide-y">
              {list.items.map((entry) => (
                <tr key={entry.id} className="align-top">
                  <td className="px-4 py-3 text-sm whitespace-nowrap text-muted-foreground">{formatTime(entry.at)}</td>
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
        <ul className="mt-4 space-y-2">
          {list.items.map((entry) => (
            <li key={entry.id} className="rounded-lg border bg-card p-3">
              <p className="text-sm text-muted-foreground">{formatTime(entry.at)}</p>
              <p className="font-bold break-words">{entry.action}</p>
              <p><Actor entry={entry} /></p>
              <p className="mt-1 flex flex-wrap items-center gap-2">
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
      {/* With a range the wrong way round the fields already say what is wrong. */}
      {!rangeError && <ListFooter list={list} empty="Belum ada catatan yang cocok." noun="catatan" />}
    </>
  );
}
