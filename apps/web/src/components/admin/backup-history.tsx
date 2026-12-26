'use client';

import { formatTime } from '@/app/(admin)/admin/labels';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatusBlock } from '@/components/ui/status-block';
import { BACKUP_KIND_LABELS, BACKUP_STATUS_LABELS, BACKUP_STATUS_TONES, VERIFICATION_STATUS_LABELS, VERIFICATION_STATUS_TONES, canVerifyBackup, formatBackupSize, type BackupItem } from './backup-format';
import { BackupPagination } from './backup-pagination';

function VerificationStatusCell({ item, compact = false }: { item: BackupItem; compact?: boolean }) {
  if (!item.verification) {
    return <span className="whitespace-nowrap text-xs text-muted-foreground">Belum diperiksa</span>;
  }
  return (
    <div className={compact ? 'min-w-44 max-w-60 space-y-1' : 'min-w-0 space-y-1'}>
      <Badge tone={VERIFICATION_STATUS_TONES[item.verification.status]} className="whitespace-nowrap">
        {VERIFICATION_STATUS_LABELS[item.verification.status]}
      </Badge>
      {item.verification.checkedAt && (
        <p className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
          {formatTime(item.verification.checkedAt)}
        </p>
      )}
      {item.verification.note && (
        <p
          title={item.verification.note}
          className={compact ? 'line-clamp-2 text-xs leading-snug text-muted-foreground break-words' : 'text-xs leading-snug text-muted-foreground break-words'}
        >
          {item.verification.note}
        </p>
      )}
    </div>
  );
}

/** The backup history: a table on wide screens, cards on narrow ones, with pagination. */
export function BackupHistory({ items, pagedItems, wide, verifyingId, onVerify, page, pageSize, totalPages, onPageChange, onPageSizeChange }: {
  items: BackupItem[];
  pagedItems: BackupItem[];
  wide: boolean;
  verifyingId: string | null;
  onVerify: (backupId: string) => void;
  page: number;
  pageSize: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}) {
  return (
    <section aria-labelledby="riwayat-pencadangan" className="overflow-hidden rounded-2xl border bg-card shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3.5 sm:px-5">
        <h2 id="riwayat-pencadangan" className="text-base font-bold">
          Riwayat Pencadangan
        </h2>
        <span className="text-xs font-semibold text-muted-foreground tabular-nums">
          {items.length} catatan
        </span>
      </div>

      {items.length === 0 ? (
        <div className="p-4">
          <StatusBlock
            kind="empty"
            title="Belum ada riwayat"
            description="Belum ada riwayat pencadangan database yang tercatat."
          />
        </div>
      ) : wide ? (
        <div tabIndex={0} className="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
          <table className="w-full min-w-[900px] text-left">
            <caption className="sr-only">Riwayat pencadangan database</caption>
            <thead className="border-b bg-surface">
              <tr>
                {['Waktu', 'Jenis', 'Berkas', 'Ukuran', 'Status', 'Verifikasi', 'Keterangan', 'Aksi'].map((name) => (
                  <th key={name} scope="col" className="px-4 py-3 text-xs font-semibold text-muted-foreground">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {pagedItems.map((item) => {
                const verifiable = canVerifyBackup(item);
                const isVerifying =
                  verifyingId === item.id ||
                  item.verification?.status === 'diminta' ||
                  item.verification?.status === 'berjalan';

                return (
                  <tr key={item.id} className="align-top transition-colors hover:bg-surface/80">
                    <td className="px-4 py-3 text-sm font-semibold whitespace-nowrap tabular-nums text-foreground">
                      {formatTime(item.finishedAt ?? item.startedAt ?? item.requestedAt)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge tone={item.kind === 'manual' ? 'neutral' : 'success'}>
                        {BACKUP_KIND_LABELS[item.kind]}
                      </Badge>
                    </td>
                    <td className="max-w-56 px-4 py-3 text-xs text-muted-foreground">
                      <div className="space-y-1">
                        <span
                          title={item.fileName ?? undefined}
                          className={`block truncate font-mono ${item.fileRemoved ? 'line-through opacity-75' : ''}`}
                        >
                          {item.fileName ?? '-'}
                        </span>
                        {item.fileRemoved && <Badge tone="neutral">Berkas sudah dihapus</Badge>}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm font-bold whitespace-nowrap tabular-nums text-foreground">
                      {formatBackupSize(item.sizeBytes)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge tone={BACKUP_STATUS_TONES[item.status]}>{BACKUP_STATUS_LABELS[item.status]}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <VerificationStatusCell item={item} compact />
                    </td>
                    <td className="min-w-40 max-w-60 px-4 py-3 text-sm break-words">
                      {item.status === 'gagal' && item.error ? (
                        <span title={item.error} className="line-clamp-2 font-medium text-destructive">{item.error}</span>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {verifiable ? (
                        <Button
                          type="button"
                          variant="outline"
                          loading={isVerifying}
                          disabled={isVerifying}
                          aria-label={`Periksa cadangan ${item.fileName ?? item.id}`}
                          onClick={() => onVerify(item.id)}
                        >
                          Periksa
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">-</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="divide-y">
          {pagedItems.map((item) => {
            const verifiable = canVerifyBackup(item);
            const isVerifying =
              verifyingId === item.id ||
              item.verification?.status === 'diminta' ||
              item.verification?.status === 'berjalan';

            return (
              <li key={item.id} className="space-y-2.5 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold text-foreground">{BACKUP_KIND_LABELS[item.kind]}</p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.fileRemoved && <Badge tone="neutral">Berkas sudah dihapus</Badge>}
                    <Badge tone={BACKUP_STATUS_TONES[item.status]}>{BACKUP_STATUS_LABELS[item.status]}</Badge>
                  </div>
                </div>
                <p className="text-sm tabular-nums text-muted-foreground">
                  {formatTime(item.finishedAt ?? item.startedAt ?? item.requestedAt)} · {formatBackupSize(item.sizeBytes)}
                </p>
                {item.fileName && (
                  <p className={`font-mono text-xs break-all text-muted-foreground ${item.fileRemoved ? 'line-through opacity-75' : ''}`}>
                    {item.fileName}
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <VerificationStatusCell item={item} />
                  {verifiable && (
                    <Button
                      type="button"
                      variant="outline"
                      loading={isVerifying}
                      disabled={isVerifying}
                      aria-label={`Periksa cadangan ${item.fileName ?? item.id}`}
                      onClick={() => onVerify(item.id)}
                    >
                      Periksa
                    </Button>
                  )}
                </div>
                {item.status === 'gagal' && item.error && (
                  <p className="rounded-lg bg-primary-soft px-3 py-2 text-xs font-semibold break-words text-primary-strong">
                    {item.error}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {items.length > 0 && (
        <BackupPagination
          total={items.length}
          page={page}
          pageSize={pageSize}
          totalPages={totalPages}
          onPageChange={onPageChange}
          onPageSizeChange={onPageSizeChange}
        />
      )}
    </section>
  );
}
