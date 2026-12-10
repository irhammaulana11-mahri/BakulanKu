import { formatRupiah, PLAN_LABELS, TRIAL_DAYS, type Plan } from '@bakulanku/shared';
import { Card, CardTitle } from '@/components/ui/card';
import { Fact } from '@/components/info/prose';
import { InDevelopment } from '@/components/info/in-development';

/** PRD section 7 ("Paket harga (usulan)"). Only what works today is listed; the rest is in IN_DEVELOPMENT. */
export const PLAN_OFFERS: { plan: Plan; price: string; period: string; points: string[] }[] = [
  {
    plan: 'pemula', price: formatRupiah(0), period: 'selamanya',
    points: ['Link toko dan pesanan', 'Hingga 100 pesanan per bulan', 'Hingga 100 produk', 'Catat kas dan pengeluaran', 'Laporan uang masuk dan keluar per periode', '1 pengguna'],
  },
  {
    plan: 'pedagang', price: formatRupiah(29_000), period: 'per bulan',
    points: ['Pesanan tanpa batas', 'Multi-satuan dan harga grosir', '1 akun karyawan dengan izin yang Anda atur', 'Catat kulakan, modal barang dihitung otomatis', 'Stok opname dan peringatan stok menipis', 'Laporan untung rugi', 'Bon pelanggan: catat, terima cicilan, dan pengingat lewat WhatsApp', `Uji coba ${TRIAL_DAYS} hari`],
  },
  {
    plan: 'juragan', price: formatRupiah(59_000), period: 'per bulan',
    points: ['Semua fitur Pedagang', 'Sampai 3 lapak dengan satu langganan', 'Hingga 5 akun karyawan per lapak', 'Unduh laporan kas ke Excel', 'Bantuan prioritas'],
  },
];

/** Paid-plan features that are not built yet (decision of the Product Owner, 8 December 2026). */
export const IN_DEVELOPMENT: readonly string[] = [
  'Pembayaran QRIS lewat BakulanKu (bayar di muka)',
];

export function PlanCards() {
  return (
    <div className="mt-4 space-y-3">
      {PLAN_OFFERS.map(({ plan, price, period, points }) => (
        <Card key={plan}>
          <CardTitle>{PLAN_LABELS[plan]}</CardTitle>
          <p className="mt-1">
            <span className="text-2xl font-extrabold tabular-nums">{price}</span> <span className="text-muted-foreground">{period}</span>
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 leading-7 marker:text-muted-foreground">
            {points.map((point) => <li key={point}>{point}</li>)}
          </ul>
        </Card>
      ))}
      <InDevelopment items={IN_DEVELOPMENT} />
      <p className="text-sm leading-6 text-muted-foreground">
        Bayar langganan: transfer manual, dikonfirmasi admin. <Fact name="planPrices" />
      </p>
    </div>
  );
}
