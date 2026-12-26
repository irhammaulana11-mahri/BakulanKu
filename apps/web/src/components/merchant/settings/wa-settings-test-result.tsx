'use client';

import { FormError } from '@/components/form-error';
import { type WaSettings } from '@/lib/store/wa-settings';
import { providerName, type Test } from './wa-settings-shared';

export function WaTestResult({ test, data }: { test: Test; data: WaSettings }) {
  return (
    <>
  {test.kind === 'running' && (
    <p role="status" className="rounded-xl border border-border bg-surface p-3.5 text-xs font-semibold text-foreground">
      Menguji… pesan uji dikirim ke nomor WhatsApp Anda sendiri.
    </p>
  )}
  {test.kind === 'done' && data.status === 'terhubung' && (
    <p role="status" className="rounded-xl bg-success-soft p-3.5 text-xs font-bold text-success-strong">
      Uji berhasil. Pesan uji masuk ke WhatsApp Anda.
    </p>
  )}
  {test.kind === 'done' && data.status === 'gagal' && (
    <FormError message={`Uji gagal. ${providerName(data.provider)} menolak sesi atau kunci ini. Periksa pengaturan dan kunci API di ${providerName(data.provider)}.`} />
  )}
  {test.kind === 'slow' && (
    <p role="status" className="rounded-xl border border-border bg-surface p-3.5 text-xs text-muted-foreground">
      Hasil uji belum masuk. Tunggu sebentar, lalu muat ulang halaman ini.
    </p>
  )}
  {test.kind === 'error' && <FormError message={test.message} />}
    </>
  );
}
