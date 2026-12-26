'use client';

import { Server, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { formatRetentionSummary, formatScheduleTimes, type BackupList, type BackupSettings } from './backup-format';

/** The automatic backup schedule, retention and server location, next to the safe restore procedure. */
export function BackupInfoGrid({ summary, settings, settingsError, activeBackup, scheduleEnabled }: {
  summary: BackupList['summary'];
  settings: BackupSettings | undefined;
  settingsError: unknown;
  activeBackup: boolean;
  scheduleEnabled: boolean;
}) {
  return (
    <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="rounded-2xl border bg-card p-5 shadow-card lg:col-span-7">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b pb-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
              <Server aria-hidden className="size-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-foreground">Backup Otomatis &amp; Lokasi Server</h2>
              <p className="text-xs text-muted-foreground">
                Dijalankan server sesuai jadwal (WIB). Cadangan lama dibersihkan otomatis sesuai batas simpan.
              </p>
            </div>
          </div>
          <Badge tone={activeBackup ? 'warning' : scheduleEnabled ? 'success' : 'neutral'}>
            {activeBackup ? 'Proses berjalan' : scheduleEnabled ? 'Aktif' : 'Nonaktif'}
          </Badge>
        </div>

        <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-surface/60 p-3">
            <dt className="text-xs font-semibold text-muted-foreground">Frekuensi</dt>
            <dd className="mt-1 text-sm font-bold text-foreground">
              {settings
                ? settings.enabled
                  ? `${settings.times.length}× setiap hari`
                  : 'Nonaktif'
                : summary.scheduleEnabled
                  ? 'Terjadwal'
                  : 'Nonaktif'}
            </dd>
            <dd className="mt-0.5 text-xs text-muted-foreground tabular-nums">
              {settings
                ? settings.enabled
                  ? `${formatScheduleTimes(settings.times)} WIB`
                  : 'Jadwal otomatis dimatikan'
                : settingsError
                  ? 'Gagal memuat jam jadwal'
                  : 'Memuat jadwal…'}
            </dd>
          </div>
          <div className="rounded-xl border border-border bg-surface/60 p-3">
            <dt className="text-xs font-semibold text-muted-foreground">Batas Simpan</dt>
            <dd className="mt-1 text-sm font-bold text-foreground">Bertingkat</dd>
            <dd className="mt-0.5 text-xs text-muted-foreground">
              {settings
                ? formatRetentionSummary(settings)
                : settingsError
                  ? 'Gagal memuat batas simpan'
                  : 'Memuat batas simpan…'}
            </dd>
          </div>
          <div className="rounded-xl border border-border bg-surface/60 p-3">
            <dt className="text-xs font-semibold text-muted-foreground">Akses Berkas</dt>
            <dd className="mt-1 text-sm font-bold text-foreground">Khusus server</dd>
            <dd className="mt-0.5 text-xs text-muted-foreground">Tidak diunduh lewat web</dd>
          </div>
        </dl>

        <div className="mt-3 rounded-xl border border-border bg-surface/40 px-3.5 py-2.5 text-xs text-muted-foreground">
          Direktori server:{' '}
          <code className="rounded bg-card px-1.5 py-0.5 font-mono text-foreground break-all">
            /srv/data/bakulanku/backup/db
          </code>
        </div>
      </div>

      <div className="rounded-2xl border border-success/30 bg-success-soft/45 p-5 shadow-card lg:col-span-5">
        <div className="flex items-center gap-2 text-success-strong">
          <ShieldCheck aria-hidden className="size-5 shrink-0" />
          <h2 className="text-base font-bold">Prosedur Pemulihan Aman</h2>
        </div>
        <ol className="mt-3 space-y-1.5 text-xs leading-relaxed text-foreground">
          <li>1. Berkas cadangan berisi data semua toko sehingga hanya dapat diakses langsung dari server.</li>
          <li>2. Periksa keutuhan berkas dari menu ini sebelum melakukan tindakan pemulihan di server.</li>
          <li>3. Buat cadangan pengaman kondisi terakhir lebih dulu sebelum menimpa data.</li>
          <li>4. Jalankan uji pemulihan berkala di server menggunakan <code className="rounded bg-card px-1 py-0.5 font-mono">restore-test.sh</code>.</li>
        </ol>
        <p className="mt-3 text-xs font-semibold text-success-strong">
          Simpan salinan cadangan di luar server secara berkala untuk mitigasi bencana.
        </p>
      </div>
    </section>
  );
}
