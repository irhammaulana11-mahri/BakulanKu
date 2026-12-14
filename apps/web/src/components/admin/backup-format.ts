import type { ResponseOf } from '@/lib/api';

export type BackupList = ResponseOf<'getAdminBackups'>;
export type BackupItem = BackupList['items'][number];
export type BackupKind = BackupItem['kind'];
export type BackupStatus = BackupItem['status'];

export const BACKUP_KIND_LABELS: Record<BackupKind, string> = {
  harian: 'Harian',
  manual: 'Atas permintaan',
  sebelum_migrasi: 'Sebelum pembaruan',
};

export const BACKUP_STATUS_LABELS: Record<BackupStatus, string> = {
  diminta: 'Menunggu',
  berjalan: 'Berjalan',
  berhasil: 'Berhasil',
  gagal: 'Gagal',
};

export const BACKUP_STATUS_TONES: Record<BackupStatus, 'neutral' | 'outline' | 'success' | 'warning'> = {
  diminta: 'neutral',
  berjalan: 'outline',
  berhasil: 'success',
  gagal: 'warning',
};

/** Formats a backup file size in bytes into a human-readable B / KB / MB / GB string. */
export function formatBackupSize(bytes: number | null): string {
  if (bytes === null || bytes < 0 || !Number.isFinite(bytes)) return '-';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1).replace('.', ',')} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1).replace('.', ',')} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2).replace('.', ',')} GB`;
}

/** Returns true when any backup item is queued or currently running on the server. */
export function hasRunningBackup(items: readonly BackupItem[]): boolean {
  return items.some((item) => item.status === 'diminta' || item.status === 'berjalan');
}

/** Returns the stale warning message when backups are overdue, or null when healthy. */
export function staleWarningMessage(stale: boolean, lastSuccessAt: string | null): string | null {
  if (!stale) return null;
  if (lastSuccessAt === null) return 'Belum pernah ada cadangan';
  return 'Belum ada cadangan berhasil dalam 36 jam terakhir. Periksa server.';
}
