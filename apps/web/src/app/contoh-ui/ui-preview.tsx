'use client';

import type { Quantity } from '@bakulanku/shared';
import { Check, Plus, ShoppingBasket } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { ErrorBlock } from '@/components/error-block';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardFooter, CardTitle } from '@/components/ui/card';
import { QuantityStepper } from '@/components/ui/quantity-stepper';
import { RupiahAmount } from '@/components/ui/rupiah-amount';
import { Sheet } from '@/components/ui/sheet';
import { StatusBlock } from '@/components/ui/status-block';
import { PhoneField, TextField } from '@/components/ui/text-field';
import { ApiError, ConnectionError } from '@/lib/api';

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-xl font-extrabold">{title}</h2>
      {children}
    </section>
  );
}

export function UiPreview() {
  const [chili, setChili] = useState<Quantity>('0.5');
  const [bunches, setBunches] = useState<Quantity>('1');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetWeight, setSheetWeight] = useState<Quantity>('0.25');
  const [saved, setSaved] = useState<Quantity | null>(null);

  return (
    <main className="mx-auto flex max-w-md flex-col gap-8 px-4 pt-6 pb-24">
      <header>
        <h1 className="text-2xl font-extrabold">Contoh komponen</h1>
        <p className="mt-1 text-muted-foreground">Halaman pengembang. Tidak tampil untuk pengguna.</p>
      </header>

      <Section id="tombol" title="Tombol">
        <Button>Terima pesanan</Button>
        <Button variant="outline">Lihat detail</Button>
        <Button variant="success"><Check aria-hidden />Sudah lunas</Button>
        <Button variant="destructive">Batalkan pesanan</Button>
        <Button variant="ghost">Nanti saja</Button>
        <Button size="lg">Kirim total ke pembeli</Button>
        <div className="flex gap-2">
          <Button size="icon" aria-label="Tambah barang"><Plus aria-hidden /></Button>
          <Button loading className="flex-1">Menyimpan…</Button>
        </div>
        <Button disabled>Belum bisa dikirim</Button>
      </Section>

      <Section id="isian" title="Isian">
        <TextField label="Nama Anda" autoComplete="name" defaultValue="Bu Sri" />
        <PhoneField defaultValue="0812 3456 7890" />
        <PhoneField label="Nomor WhatsApp pembeli" defaultValue="0812" error="Nomor WhatsApp tidak valid" />
        <TextField label="Catatan untuk penjual" optional placeholder="Misal: cabainya yang merah saja" />
      </Section>

      <Section id="jumlah" title="Jumlah">
        <QuantityStepper label="Cabai merah" unit="kg" step="0.25" min="0" max="10" value={chili} onChange={setChili} />
        <QuantityStepper label="Bayam" unit="ikat" step="1" min="1" max="20" value={bunches} onChange={setBunches} />
      </Section>

      <Section id="angka" title="Angka rupiah">
        <RupiahAmount amount={14000} size="md" label="Harga per kg" />
        <RupiahAmount amount={51800} label="Total final" />
        <RupiahAmount amount={1250000} size="xl" tone="success" label="Uang masuk hari ini" />
      </Section>

      <Section id="kartu" title="Kartu">
        <Card>
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardTitle>Pesanan #A12 · Bu Rina</CardTitle>
              <CardDescription>3 barang · ambil jam 07.30</CardDescription>
            </div>
            <ShoppingBasket aria-hidden className="size-6 shrink-0 text-primary-strong" />
          </div>
          <RupiahAmount className="mt-3" amount={51800} size="md" label="Perkiraan total" />
          <CardFooter>
            <Button className="flex-1">Timbang</Button>
            <Button variant="outline" className="flex-1">Detail</Button>
          </CardFooter>
        </Card>
      </Section>

      <Section id="sheet" title="Sheet">
        <Button variant="outline" onClick={() => setSheetOpen(true)}>Ubah berat cabai</Button>
        {saved && <p role="status" className="font-semibold text-success">Tersimpan: {saved.replace('.', ',')} kg</p>}
        <Sheet
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          title="Berat cabai merah"
          description="Sesuaikan dengan hasil timbangan."
          footer={(
            <Button
              size="lg"
              onClick={() => {
                setSaved(sheetWeight);
                setSheetOpen(false);
              }}
            >
              Simpan berat
            </Button>
          )}
        >
          <QuantityStepper label="Berat" unit="kg" step="0.25" min="0" max="5" value={sheetWeight} onChange={setSheetWeight} />
        </Sheet>
      </Section>

      <Section id="status" title="Status">
        <StatusBlock kind="empty" title="Belum ada pesanan" description="Bagikan link toko Anda ke WhatsApp pelanggan." />
        <StatusBlock kind="loading" title="Memuat pesanan…" />
        <StatusBlock kind="success" title="Pesanan selesai" description="Uang masuk sudah dicatat di buku kas." />
        <ErrorBlock error={new ConnectionError('network')} onRetry={() => {}} />
        <ErrorBlock error={new ApiError(502, 'server_bermasalah', 'Server sedang bermasalah. Coba lagi sebentar lagi.')} onRetry={() => {}} />
        <ErrorBlock error={new ApiError(403, 'tidak_diizinkan', 'Anda tidak punya izin untuk melihat buku kas.')} onRetry={() => {}} />
      </Section>
    </main>
  );
}
