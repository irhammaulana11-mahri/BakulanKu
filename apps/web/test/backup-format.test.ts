import { describe, expect, it } from 'vitest';
import {
  BACKUP_KIND_LABELS,
  BACKUP_STATUS_LABELS,
  formatBackupSize,
  hasRunningBackup,
  staleWarningMessage,
  type BackupItem,
} from '@/components/admin/backup-format';

function makeItem(overrides: Partial<BackupItem> = {}): BackupItem {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    kind: 'harian',
    status: 'berhasil',
    requestedAt: '2026-12-14T20:00:00.000Z',
    startedAt: '2026-12-14T20:00:05.000Z',
    finishedAt: '2026-12-14T20:00:45.000Z',
    sizeBytes: 1024,
    fileName: 'bakulanku-20261214.dump',
    error: null,
    fileRemoved: false,
    verification: null,
    ...overrides,
  };
}

describe('backup-format helpers', () => {
  it('formats backup sizes in B, KB, MB, and GB', () => {
    expect(formatBackupSize(null)).toBe('-');
    expect(formatBackupSize(-1)).toBe('-');
    expect(formatBackupSize(512)).toBe('512 B');
    expect(formatBackupSize(1536)).toBe('1,5 KB');
    expect(formatBackupSize(2_621_440)).toBe('2,5 MB');
    expect(formatBackupSize(2_147_483_648)).toBe('2,00 GB');
  });

  it('maps backup kinds and statuses to Indonesian labels', () => {
    expect(BACKUP_KIND_LABELS).toEqual({
      harian: 'Harian',
      manual: 'Atas permintaan',
      sebelum_migrasi: 'Sebelum pembaruan',
    });
    expect(BACKUP_STATUS_LABELS).toEqual({
      diminta: 'Menunggu',
      berjalan: 'Berjalan',
      berhasil: 'Berhasil',
      gagal: 'Gagal',
    });
  });

  it('detects running or queued backups', () => {
    expect(hasRunningBackup([])).toBe(false);
    expect(hasRunningBackup([makeItem({ status: 'berhasil' }), makeItem({ status: 'gagal' })])).toBe(false);
    expect(hasRunningBackup([makeItem({ status: 'diminta' })])).toBe(true);
    expect(hasRunningBackup([makeItem({ status: 'berjalan' })])).toBe(true);
  });

  it('returns the right stale warning message', () => {
    expect(staleWarningMessage(false, '2026-12-14T20:00:45.000Z')).toBeNull();
    expect(staleWarningMessage(false, null)).toBeNull();
    expect(staleWarningMessage(true, null)).toBe('Belum pernah ada cadangan');
    expect(staleWarningMessage(true, '2026-12-12T20:00:45.000Z')).toBe(
      'Belum ada cadangan berhasil dalam 36 jam terakhir. Periksa server.',
    );
  });
});
