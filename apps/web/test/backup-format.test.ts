import { describe, expect, it } from 'vitest';
import {
  BACKUP_KIND_LABELS,
  BACKUP_STATUS_LABELS,
  VERIFICATION_STATUS_LABELS,
  canVerifyBackup,
  formatBackupSize,
  formatRetentionSummary,
  formatScheduleTimes,
  hasRunningBackup,
  hasRunningVerification,
  isSettingsDirty,
  schedulerWarningMessage,
  settingsToDraft,
  staleWarningMessage,
  validateBackupSettings,
  type BackupItem,
  type BackupSettings,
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

function makeSettings(overrides: Partial<BackupSettings> = {}): BackupSettings {
  return {
    enabled: true,
    times: ['01:30', '11:30', '18:30'],
    keepAllDays: 3,
    keepDailyDays: 17,
    keepWeeklyDays: 73,
    keepLatest: 2,
    changedAt: '2026-12-15T00:00:00.000Z',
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

  it('maps backup kinds, statuses, and verification statuses to Indonesian labels', () => {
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
    expect(VERIFICATION_STATUS_LABELS).toEqual({
      diminta: 'Menunggu periksa',
      berjalan: 'Sedang diperiksa',
      lolos: 'Lolos',
      gagal: 'Gagal periksa',
    });
  });

  it('detects running or queued backups and verifications', () => {
    expect(hasRunningBackup([])).toBe(false);
    expect(hasRunningBackup([makeItem({ status: 'berhasil' }), makeItem({ status: 'gagal' })])).toBe(false);
    expect(hasRunningBackup([makeItem({ status: 'diminta' })])).toBe(true);
    expect(hasRunningBackup([makeItem({ status: 'berjalan' })])).toBe(true);

    expect(hasRunningVerification([makeItem({ verification: null })])).toBe(false);
    expect(hasRunningVerification([makeItem({ verification: { status: 'lolos', checkedAt: null, note: null } })])).toBe(false);
    expect(hasRunningVerification([makeItem({ verification: { status: 'diminta', checkedAt: null, note: null } })])).toBe(true);
    expect(hasRunningVerification([makeItem({ verification: { status: 'berjalan', checkedAt: null, note: null } })])).toBe(true);
  });

  it('determines whether a backup row can be verified', () => {
    expect(canVerifyBackup(makeItem({ verification: null }))).toBe(true);
    expect(canVerifyBackup(makeItem({ fileRemoved: true }))).toBe(false);
    expect(canVerifyBackup(makeItem({ status: 'gagal', fileName: null }))).toBe(false);
    expect(canVerifyBackup(makeItem({ status: 'diminta', fileName: null }))).toBe(false);
    expect(canVerifyBackup(makeItem({ verification: { status: 'lolos', checkedAt: null, note: null } }))).toBe(false);
    expect(canVerifyBackup(makeItem({ verification: { status: 'gagal', checkedAt: null, note: null } }))).toBe(false);
    expect(canVerifyBackup(makeItem({ verification: { status: 'diminta', checkedAt: null, note: null } }))).toBe(false);
    expect(canVerifyBackup(makeItem({ verification: { status: 'berjalan', checkedAt: null, note: null } }))).toBe(false);
  });

  it('returns stale and scheduler warnings', () => {
    expect(staleWarningMessage(false, '2026-12-14T20:00:45.000Z')).toBeNull();
    expect(staleWarningMessage(false, null)).toBeNull();
    expect(staleWarningMessage(true, null)).toBe('Belum pernah ada cadangan');
    expect(staleWarningMessage(true, '2026-12-12T20:00:45.000Z')).toBe(
      'Belum ada cadangan berhasil dalam 36 jam terakhir. Periksa server.',
    );

    expect(schedulerWarningMessage(true, '2026-12-15T00:59:30.000Z')).toBeNull();
    expect(schedulerWarningMessage(false, null)).toBe(
      'Penjadwal backup otomatis di server belum pernah melapor. Periksa server.',
    );
    expect(schedulerWarningMessage(false, '2026-12-15T00:50:00.000Z')).toBe(
      'Penjadwal backup otomatis di server belum merespons lebih dari 5 menit. Periksa server.',
    );
  });

  it('formats schedule hours and retention summary', () => {
    expect(formatScheduleTimes(['18:30', '01:30', '11:30'])).toBe('01.30, 11.30, 18.30');
    expect(formatRetentionSummary(makeSettings())).toBe(
      '3 hr semua · 17 hr harian · 73 hr mingguan · min. 2 terbaru',
    );
  });

  it('tracks settings draft dirty state', () => {
    const saved = makeSettings();
    const draft = settingsToDraft(saved);
    expect(isSettingsDirty(draft, saved)).toBe(false);
    expect(isSettingsDirty({ ...draft, enabled: false }, saved)).toBe(true);
    expect(isSettingsDirty({ ...draft, keepAllDays: '4' }, saved)).toBe(true);
    expect(isSettingsDirty({ ...draft, times: ['01:30', '11:30'] }, saved)).toBe(true);
  });

  it('validates backup settings against backupSettingsBody rules', () => {
    const saved = makeSettings();
    const okResult = validateBackupSettings(settingsToDraft(saved));
    expect(okResult).toEqual({
      ok: true,
      body: {
        enabled: true,
        times: ['01:30', '11:30', '18:30'],
        keepAllDays: 3,
        keepDailyDays: 17,
        keepWeeklyDays: 73,
        keepLatest: 2,
      },
    });

    const dupTimes = validateBackupSettings({
      ...settingsToDraft(saved),
      times: ['01:30', '01:30'],
    });
    expect(dupTimes.ok).toBe(false);
    if (!dupTimes.ok) expect(dupTimes.errors.times).toBe('Jam tidak boleh sama.');

    const badOrder = validateBackupSettings({
      ...settingsToDraft(saved),
      keepAllDays: '10',
      keepDailyDays: '10',
      keepWeeklyDays: '10',
    });
    expect(badOrder.ok).toBe(false);
    if (!badOrder.ok) {
      expect(badOrder.errors.keepDailyDays).toBe(
        'Batas simpan satu per hari harus lebih lama dari batas simpan semua.',
      );
      expect(badOrder.errors.keepWeeklyDays).toBeTruthy();
    }

    const outOfRange = validateBackupSettings({
      ...settingsToDraft(saved),
      keepAllDays: '0',
      keepLatest: '25',
    });
    expect(outOfRange.ok).toBe(false);
    if (!outOfRange.ok) {
      expect(outOfRange.errors.keepAllDays).toBe('Isi angka bulat 1 sampai 30 hari.');
      expect(outOfRange.errors.keepLatest).toBe('Isi angka bulat 2 sampai 20 berkas.');
    }
  });
});
