import { formatRupiah, limitsFor, PLAN_LABELS, TRIAL_DAYS, type Plan } from '@bakulanku/shared';
import { Card, CardTitle } from '@/components/ui/card';
import { Fact } from '@/components/info/prose';
import { InDevelopment } from '@/components/info/in-development';

/** PRD section 7 ("Paket harga (usulan)"). Only what works today is listed; the rest is in IN_DEVELOPMENT. */
export const PLAN_OFFERS: { plan: Plan; price: string; period: string; points: string[] }[] = [
  {
    plan: 'pemula', price: formatRupiah(0), period: 'selamanya',
    points: ['Semua fitur Pedagang', 'Hingga 100 transaksi per bulan (pesanan online dan penjualan Kasir)', 'Hingga 100 produk', '1 akun karyawan dengan izin yang Anda atur'],
  },
  {
    plan: 'pedagang', price: formatRupiah(29_000), period: 'per bulan',
    points: ['Transaksi dan produk tanpa batas', 'Link toko, pesanan, dan Kasir untuk pembeli di lapak', 'Multi-satuan dan harga grosir', '1 akun karyawan dengan izin yang Anda atur', 'Catat kulakan, modal barang dihitung otomatis', 'Stok opname dan peringatan stok menipis', 'Laporan untung rugi', 'Bon pelanggan: catat, terima cicilan, dan pengingat lewat WhatsApp', `Uji coba ${TRIAL_DAYS} hari`],
  },
  {
    plan: 'juragan', price: formatRupiah(59_000), period: 'per bulan',
    points: ['Semua fitur Pedagang', 'Sampai 3 lapak dengan satu langganan', 'Hingga 5 akun karyawan per lapak', 'Unduh laporan kas ke Excel', 'Bantuan prioritas'],
  },
];

const PLANS: readonly Plan[] = ['pemula', 'pedagang', 'juragan'];
const limits = (plan: Plan) => limitsFor({ plan });
const count = (value: number | null, none = 'Tanpa batas') => (value === null ? none : String(value));

/** A cell is `true` (included), `false` (not included) or a short text. */
export type ComparisonCell = boolean | string;
export interface ComparisonRow { label: string; hint?: string; cells: Record<Plan, ComparisonCell> }
export interface ComparisonGroup { title: string; rows: ComparisonRow[] }

const everyone = (value: ComparisonCell): Record<Plan, ComparisonCell> => ({ pemula: value, pedagang: value, juragan: value });

/**
 * The plan comparison of the landing page. Numbers come from `limitsFor`, so the page cannot drift from what the API enforces.
 * Only what works today (rule 16).
 */
export const PLAN_COMPARISON: ComparisonGroup[] = [
  {
    title: 'Pesanan dan toko',
    rows: [
      { label: 'Link toko dan pesanan online', cells: everyone(true) },
      { label: 'Kasir untuk pembeli yang datang ke lapak', cells: everyone(true) },
      { label: 'Transaksi per bulan (pesanan online dan Kasir)', cells: Object.fromEntries(PLANS.map((p) => [p, count(limits(p).ordersPerMonth)])) as Record<Plan, string> },
      { label: 'Produk aktif', cells: Object.fromEntries(PLANS.map((p) => [p, count(limits(p).activeProducts)])) as Record<Plan, string> },
      { label: 'Bayar saat ambil: tunai atau QRIS milik Anda', hint: 'QRIS didaftarkan sendiri oleh pedagang, uang langsung ke rekening Anda, dan Anda yang memastikan uang masuk.', cells: everyone(true) },
      { label: 'Bayar di muka: QRIS atau transfer ke pedagang', hint: 'Pembeli membayar langsung ke QRIS atau rekening pedagang lalu mengirim bukti bayar. Pedagang yang mengecek uangnya masuk, lalu pesanan disiapkan. Tanpa biaya admin dari BakulanKu.', cells: everyone(true) },
      { label: 'Jumlah lapak', cells: Object.fromEntries(PLANS.map((p) => [p, limits(p).stalls === 1 ? '1 lapak' : `Sampai ${limits(p).stalls} lapak`])) as Record<Plan, string> },
    ],
  },
  {
    title: 'Uang dan stok',
    rows: [
      { label: 'Catat kas dan pengeluaran, laporan uang masuk dan keluar', cells: everyone(true) },
      { label: 'Multi-satuan dan harga grosir', cells: everyone(true) },
      { label: 'Kulakan dan modal barang dihitung otomatis', cells: everyone(true) },
      { label: 'Laporan untung rugi', cells: everyone(true) },
      { label: 'Stok opname dan peringatan stok menipis', cells: everyone(true) },
      { label: 'Bon pelanggan dengan pengingat WhatsApp', cells: everyone(true) },
      { label: 'Unduh laporan kas ke Excel', cells: { pemula: false, pedagang: false, juragan: true } },
    ],
  },
  {
    title: 'Tim dan bantuan',
    rows: [
      { label: 'Akun karyawan', hint: 'Izin tiap karyawan Anda atur sendiri.', cells: Object.fromEntries(PLANS.map((p) => [p, limits(p).employees === 0 ? 'Hanya pemilik' : `${limits(p).employees} akun${p === 'juragan' ? ' per lapak' : ''}`])) as Record<Plan, string> },
      { label: 'Bantuan prioritas', cells: { pemula: false, pedagang: false, juragan: true } },
    ],
  },
];

/** Paid-plan features that are not built yet (decision of the Product Owner, 8 December 2026). */
export const IN_DEVELOPMENT: readonly string[] = [
  'Bon dari pesanan online (bon dari Kasir sudah ada)',
  'Laporan gabungan antar lapak',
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
