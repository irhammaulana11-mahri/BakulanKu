'use client';

import { Bluetooth, CheckCircle2, Info, Printer, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { FormError } from '@/components/form-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NoticeBadge } from '@/components/ui/notice-badge';
import {
  isBluetoothSupported,
  loadPrinterSettings,
  FOOTER_NOTE_MAX,
  forgetBluetoothPrinter,
  pairBluetoothPrinter,
  printTestBluetooth,
  savePrinterSettings,
  type PaperWidth,
  type PrinterSettings,
} from '@/lib/merchant/printer';
import { cn } from '@/lib/utils';
import { useMerchantStore } from '../merchant-store';

export function PrinterSettingsSection() {
  const { store } = useMerchantStore();
  const [settings, setSettings] = useState<PrinterSettings>(() => loadPrinterSettings(store.storeId));
  const [bluetoothReady, setBluetoothReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    setSettings(loadPrinterSettings(store.storeId));
    setBluetoothReady(isBluetoothSupported());
  }, [store.storeId]);

  async function handlePair() {
    setBusy(true);
    setError('');
    try {
      const device = await pairBluetoothPrinter();
      const next: PrinterSettings = { ...settings, deviceId: device.id, deviceName: device.name };
      setSettings(next);
      savePrinterSettings(store.storeId, next);
      setNotice(`Printer "${device.name}" terhubung di perangkat ini.`);
    } catch (err) {
      if (err instanceof Error && err.name === 'NotFoundError') {
        setError('Pemilihan printer dibatalkan.');
      } else {
        setError(err instanceof Error ? err.message : 'Gagal menghubungkan printer Bluetooth.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleTestPrint() {
    setBusy(true);
    setError('');
    try {
      await printTestBluetooth(store.name, settings);
      setNotice('Uji cetak berhasil dikirim ke printer.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim uji cetak.');
    } finally {
      setBusy(false);
    }
  }

  function handleUnpair() {
    forgetBluetoothPrinter();
    const next: PrinterSettings = { ...settings, deviceId: null, deviceName: null };
    setSettings(next);
    savePrinterSettings(store.storeId, next);
    setNotice('Koneksi printer Bluetooth dihapus dari perangkat ini.');
  }

  function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    savePrinterSettings(store.storeId, settings);
    setNotice('Pengaturan struk disimpan untuk perangkat ini.');
  }

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
      <NoticeBadge message={notice} onDismiss={() => setNotice('')} />

      {/* Left: Bluetooth Pairing */}
      <section aria-labelledby="pairing-printer" className="space-y-4 rounded-2xl border bg-card p-5 shadow-card lg:col-span-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <div className="flex items-center gap-2">
            <Bluetooth aria-hidden className="size-4 text-primary-strong" />
            <h3 id="pairing-printer" className="text-base font-extrabold">Pairing Printer Bluetooth</h3>
          </div>
          <Badge tone={settings.deviceId ? 'success' : 'neutral'}>
            {settings.deviceId ? 'Terhubung' : 'Belum terhubung'}
          </Badge>
        </div>

        <div className="rounded-xl border bg-surface/70 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Perangkat tersimpan</p>
          <p className="mt-1 text-base font-extrabold text-foreground">
            {settings.deviceName ?? 'Belum ada printer Bluetooth dipilih'}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Pengaturan pairing disimpan khusus di browser/HP ini untuk {store.name}.
          </p>
        </div>

        <FormError message={error} />

        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
          <Button
            type="button"
            loading={busy}
            disabled={!bluetoothReady}
            onClick={() => void handlePair()}
            className="gap-1.5"
          >
            <Bluetooth aria-hidden className="size-4" />
            {settings.deviceId ? 'Ganti printer Bluetooth' : 'Hubungkan printer Bluetooth'}
          </Button>

          {settings.deviceId && (
            <>
              <Button type="button" variant="outline" loading={busy} onClick={() => void handleTestPrint()} className="gap-1.5">
                <Printer aria-hidden className="size-4" />
                Uji cetak
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={handleUnpair}
                className="gap-1.5 text-destructive hover:bg-primary-soft/40"
              >
                <Trash2 aria-hidden className="size-4" />
                Putuskan
              </Button>
            </>
          )}
        </div>

        <div className="flex items-start gap-2.5 rounded-xl bg-surface p-3.5 text-xs leading-relaxed text-muted-foreground">
          <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-primary-strong" />
          <p>
            {bluetoothReady
              ? 'Pastikan printer thermal Bluetooth Anda sudah menyala. Jika printer tidak memakai protokol ESC/POS standar, Anda tetap bisa memakai tombol Cetak via Browser.'
              : 'Browser ini belum mendukung pairing Web Bluetooth langsung. Anda tetap bisa mencetak struk menggunakan tombol Cetak via Browser (mendukung printer sistem/Android & PDF).'}
          </p>
        </div>
      </section>

      {/* Right: Receipt Format Settings */}
      <form onSubmit={handleSave} className="space-y-4 rounded-2xl border bg-card p-5 shadow-card lg:col-span-6">
        <div className="flex items-center gap-2 border-b pb-3">
          <Printer aria-hidden className="size-4 text-primary-strong" />
          <h3 className="text-base font-extrabold">Format Struk Pembelian</h3>
        </div>

        <div className="space-y-2">
          <span className="text-sm font-semibold text-foreground">Lebar kertas thermal</span>
          <div className="grid grid-cols-2 gap-2.5">
            {(['58mm', '80mm'] as PaperWidth[]).map((width) => {
              const active = settings.paperWidth === width;
              return (
                <button
                  key={width}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSettings((prev) => ({ ...prev, paperWidth: width }))}
                  className={cn(
                    'flex min-h-12 items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-bold transition-colors',
                    active
                      ? 'border-primary bg-primary-soft text-primary-strong'
                      : 'border-border bg-surface text-foreground hover:bg-card',
                  )}
                >
                  {active && <CheckCircle2 aria-hidden className="size-4" />}
                  Kertas {width}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="footer-note" className="text-sm font-semibold text-foreground">
            Catatan kaki struk <span className="font-normal text-muted-foreground">(opsional)</span>
          </label>
          <textarea
            id="footer-note"
            rows={5}
            maxLength={FOOTER_NOTE_MAX}
            placeholder={'Contoh:\nTerima kasih sudah berbelanja!\nBuka setiap hari pukul 05.00–12.00.'}
            value={settings.footerNote}
            onChange={(event) => setSettings((prev) => ({ ...prev, footerNote: event.target.value }))}
            className="w-full rounded-xl border border-input bg-card px-3.5 py-3 text-base text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          />
          <p className="text-xs text-muted-foreground">Bisa beberapa baris, maksimal {FOOTER_NOTE_MAX} huruf. Tersimpan di HP ini.</p>
        </div>

        <div className="flex justify-end pt-1">
          <Button type="submit" className="w-full sm:w-auto">
            Simpan pengaturan struk
          </Button>
        </div>
      </form>
    </div>
  );
}
