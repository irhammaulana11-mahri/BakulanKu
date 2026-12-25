import { apiSchema } from '@bakulanku/shared';
import type { RequestInput, ResponseOf } from '@/lib/api';

export type BackupList = ResponseOf<'getAdminBackups'>;
export type BackupItem = BackupList['items'][number];
export type BackupKind = BackupItem['kind'];
export type BackupStatus = BackupItem['status'];
export type BackupSummary = BackupList['summary'];
export type BackupVerification = NonNullable<BackupItem['verification']>;
export type BackupVerificationStatus = BackupVerification['status'];
export type BackupSettings = ResponseOf<'getAdminBackupSettings'>;
export type BackupSettingsBody = RequestInput<'saveAdminBackupSettings'>['body'];

export interface BackupSettingsDraft {
  enabled: boolean;
  times: string[];
  keepAllDays: string;
  keepDailyDays: string;
  keepWeeklyDays: string;
  keepLatest: string;
}

export interface BackupSettingsFieldErrors {
  times?: string;
  keepAllDays?: string;
  keepDailyDays?: string;
  keepWeeklyDays?: string;
  keepLatest?: string;
}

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

export const VERIFICATION_STATUS_LABELS: Record<BackupVerificationStatus, string> = {
  diminta: 'Menunggu periksa',
  berjalan: 'Sedang diperiksa',
  lolos: 'Lolos',
  gagal: 'Gagal periksa',
};

export const VERIFICATION_STATUS_TONES: Record<BackupVerificationStatus, 'neutral' | 'outline' | 'success' | 'warning'> = {
  diminta: 'neutral',
  berjalan: 'outline',
  lolos: 'success',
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

/** Formats WIB schedule hours (e.g. ["18:30", "01:30"]) into sorted Indonesian display ("01.30, 18.30"). */
export function formatScheduleTimes(times: readonly string[]): string {
  return [...times]
    .sort((a, b) => a.localeCompare(b))
    .map((time) => time.replace(':', '.'))
    .join(', ');
}

/** Formats retention numbers into a compact summary line. */
export function formatRetentionSummary(
  settings: Pick<BackupSettings, 'keepAllDays' | 'keepDailyDays' | 'keepWeeklyDays' | 'keepLatest'>,
): string {
  return `${settings.keepAllDays} hr semua · ${settings.keepDailyDays} hr harian · ${settings.keepWeeklyDays} hr mingguan · min. ${settings.keepLatest} terbaru`;
}

/** Returns true when any backup item is queued or currently running on the server. */
export function hasRunningBackup(items: readonly BackupItem[]): boolean {
  return items.some((item) => item.status === 'diminta' || item.status === 'berjalan');
}

/** Returns true when any backup item has a pending or running verification check. */
export function hasRunningVerification(items: readonly BackupItem[]): boolean {
  return items.some(
    (item) => item.verification?.status === 'diminta' || item.verification?.status === 'berjalan',
  );
}

/** Returns true when a backup row has a file on the server that has not been verified yet. */
export function canVerifyBackup(item: BackupItem): boolean {
  return item.status === 'berhasil' && !item.fileRemoved && item.fileName !== null && item.verification === null;
}

/** Returns the stale warning message when backups are overdue, or null when healthy. */
export function staleWarningMessage(stale: boolean, lastSuccessAt: string | null): string | null {
  if (!stale) return null;
  if (lastSuccessAt === null) return 'Belum pernah ada cadangan';
  return 'Belum ada cadangan berhasil dalam 36 jam terakhir. Periksa server.';
}

/** Returns a warning message when the server backup scheduler has not reported in. */
export function schedulerWarningMessage(schedulerAlive: boolean, schedulerSeenAt: string | null): string | null {
  if (schedulerAlive) return null;
  if (schedulerSeenAt === null) {
    return 'Penjadwal backup otomatis di server belum pernah melapor. Periksa server.';
  }
  return 'Penjadwal backup otomatis di server belum merespons lebih dari 5 menit. Periksa server.';
}

/** Converts API backup settings to editable form draft strings. */
export function settingsToDraft(settings: BackupSettings): BackupSettingsDraft {
  return {
    enabled: settings.enabled,
    times: [...settings.times],
    keepAllDays: String(settings.keepAllDays),
    keepDailyDays: String(settings.keepDailyDays),
    keepWeeklyDays: String(settings.keepWeeklyDays),
    keepLatest: String(settings.keepLatest),
  };
}

/** Returns true when the settings draft differs from the saved server settings. */
export function isSettingsDirty(draft: BackupSettingsDraft, saved: BackupSettings): boolean {
  if (draft.enabled !== saved.enabled) return true;
  if (draft.times.length !== saved.times.length) return true;
  if (draft.times.some((t, idx) => t !== saved.times[idx])) return true;
  return (
    draft.keepAllDays !== String(saved.keepAllDays) ||
    draft.keepDailyDays !== String(saved.keepDailyDays) ||
    draft.keepWeeklyDays !== String(saved.keepWeeklyDays) ||
    draft.keepLatest !== String(saved.keepLatest)
  );
}

function parseIntField(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const num = Number(trimmed);
  return Number.isSafeInteger(num) ? num : null;
}

/** Validates settings draft against `apiSchema.backupSettingsBody` and returns Indonesian field errors. */
export function validateBackupSettings(
  draft: BackupSettingsDraft,
): { ok: true; body: BackupSettingsBody } | { ok: false; errors: BackupSettingsFieldErrors } {
  const errors: BackupSettingsFieldErrors = {};
  const times = draft.times.map((t) => t.trim());
  const keepAllDays = parseIntField(draft.keepAllDays);
  const keepDailyDays = parseIntField(draft.keepDailyDays);
  const keepWeeklyDays = parseIntField(draft.keepWeeklyDays);
  const keepLatest = parseIntField(draft.keepLatest);

  if (keepAllDays === null || keepAllDays < 1 || keepAllDays > 30) {
    errors.keepAllDays = 'Isi angka bulat 1 sampai 30 hari.';
  }
  if (keepDailyDays === null || keepDailyDays < 3 || keepDailyDays > 90) {
    errors.keepDailyDays = 'Isi angka bulat 3 sampai 90 hari.';
  }
  if (keepWeeklyDays === null || keepWeeklyDays < 14 || keepWeeklyDays > 365) {
    errors.keepWeeklyDays = 'Isi angka bulat 14 sampai 365 hari.';
  }
  if (keepLatest === null || keepLatest < 2 || keepLatest > 20) {
    errors.keepLatest = 'Isi angka bulat 2 sampai 20 berkas.';
  }

  const parsed = apiSchema.backupSettingsBody.safeParse({
    enabled: draft.enabled,
    times,
    keepAllDays: keepAllDays ?? -1,
    keepDailyDays: keepDailyDays ?? -1,
    keepWeeklyDays: keepWeeklyDays ?? -1,
    keepLatest: keepLatest ?? -1,
  });

  if (parsed.success && Object.keys(errors).length === 0) {
    return { ok: true, body: parsed.data };
  }

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (key === 'times' && !errors.times) {
        errors.times = issue.message;
      } else if (key === 'keepDailyDays' && !errors.keepDailyDays) {
        errors.keepDailyDays = issue.message;
      } else if (key === 'keepWeeklyDays' && !errors.keepWeeklyDays) {
        errors.keepWeeklyDays = issue.message;
      } else if (key === 'keepAllDays' && !errors.keepAllDays) {
        errors.keepAllDays = issue.message;
      } else if (key === 'keepLatest' && !errors.keepLatest) {
        errors.keepLatest = issue.message;
      }
    }
  }

  return { ok: false, errors };
}
