import { formatRupiah, PLAN_LABELS, TRIAL_DAYS, type Plan } from '@bakulanku/shared';
import { Card, CardTitle } from '@/components/ui/card';
import { Fact } from '@/components/info/prose';

/** PRD section 7 ("Paket harga (usulan)"). Limits match `limitsFor` in packages/shared. */
export const PLAN_OFFERS: { plan: Plan; price: string; period: string; points: string[] }[] = [
  {
    plan: 'pemula', price: formatRupiah(0), period: 'selamanya',
    points: ['Link toko dan pesanan', 'Hingga 100 pesanan per bulan', 'Hingga 100 produk', 'Catat kas dan pengeluaran', '1 pengguna'],
  },
  {
    plan: 'pedagang', price: formatRupiah(29_000), period: 'per bulan',
    points: [
      'Pesanan tanpa batas', 'QRIS tercatat otomatis', 'Laporan untung rugi', 'Bon pelanggan dan pengingat',
      'Multi-satuan, harga grosir, kulakan, stok opname', 'Pemilik + 1 karyawan', `Uji coba ${TRIAL_DAYS} hari`,
    ],
  },
  {
    plan: 'juragan', price: formatRupiah(59_000), period: 'per bulan',
    points: ['Semua fitur Pedagang', 'Hingga 5 karyawan', 'Lebih dari satu lapak', 'Ekspor laporan ke Excel', 'Bantuan prioritas'],
  },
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
      <p className="text-sm leading-6 text-muted-foreground">
        Bayar tahunan: gratis 2 bulan. <Fact name="planPrices" />
      </p>
    </div>
  );
}
