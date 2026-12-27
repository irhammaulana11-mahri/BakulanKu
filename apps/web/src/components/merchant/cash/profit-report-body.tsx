import { formatRupiah } from '@bakulanku/shared';
import { Calculator, Receipt, TriangleAlert } from 'lucide-react';
import { expenseCategoryLabel } from '@/lib/merchant/cash';
import type { ResponseOf } from '@/lib/api';
import { ProfitCompositionChart, ProportionRow, TopProductsProfitChart } from './cash-report-charts';
import { ProfitProductsSection } from './profit-products-section';

export type ProfitData = ResponseOf<'getProfitReport'>;

export function ProfitReportBody({ data }: { data: ProfitData }) {
  const products = data.products;

  return (
    <div className="space-y-5">
      {!data.complete && (
        <div role="note" className="flex gap-3 rounded-2xl border border-primary/30 bg-primary-soft p-4 text-primary-strong">
          <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
          <p className="text-sm leading-relaxed">
            Laporan belum lengkap. {data.linesWithoutCost} barang terjual senilai {formatRupiah(data.salesWithoutCost)} belum diketahui modalnya
            (stoknya kosong atau stoknya tidak dicatat), jadi tidak ikut dihitung di untung rugi. Catat kulakannya agar modalnya terhitung.
          </p>
        </div>
      )}

      <ProfitCompositionChart
        sales={data.salesWithCost}
        costOfGoods={data.costOfGoods}
        operatingExpenses={data.operatingExpenses}
        profit={data.profit}
      />

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Left: Calculation & Expense Breakdown */}
        <div className="space-y-5 lg:col-span-5">
          <section aria-labelledby="rincian-hitung" className="rounded-2xl border bg-card p-5 shadow-card">
            <div className="mb-3 flex items-center gap-2 border-b pb-3">
              <Calculator aria-hidden className="size-4 text-primary-strong" />
              <h2 id="rincian-hitung" className="text-base font-extrabold">Rincian Perhitungan</h2>
            </div>
            <dl className="divide-y text-sm">
              <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                <dt className="text-muted-foreground">Penjualan (modal diketahui)</dt>
                <dd className="font-bold tabular-nums">{formatRupiah(data.salesWithCost)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-muted-foreground">Modal barang terjual</dt>
                <dd className="font-bold tabular-nums">−{formatRupiah(data.costOfGoods)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="font-semibold text-foreground">Untung kotor</dt>
                <dd className="font-extrabold tabular-nums">{formatRupiah(data.grossProfit)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-muted-foreground">Biaya (selain kulakan)</dt>
                <dd className="font-bold tabular-nums">−{formatRupiah(data.operatingExpenses)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 pt-3">
                <dt className="font-extrabold text-foreground">Untung rugi bersih</dt>
                <dd className={data.profit < 0 ? 'text-base font-extrabold tabular-nums text-primary-strong' : 'text-base font-extrabold tabular-nums text-success-strong'}>
                  {formatRupiah(data.profit)}
                </dd>
              </div>
            </dl>
            <p className="mt-4 rounded-xl bg-surface p-3 text-xs leading-relaxed text-muted-foreground">
              Kulakan tidak dihitung sebagai biaya. Uangnya sudah keluar, tetapi barangnya masih jadi stok. Modalnya masuk ke laporan ini saat barangnya terjual.
            </p>
          </section>

          {data.expensesByCategory.length > 0 && (
            <section aria-labelledby="biaya" className="rounded-2xl border bg-card p-5 shadow-card">
              <div className="mb-3 flex items-center gap-2 border-b pb-3">
                <Receipt aria-hidden className="size-4 text-primary-strong" />
                <h2 id="biaya" className="text-base font-extrabold">Biaya menurut jenis</h2>
              </div>
              <ul className="divide-y">
                {data.expensesByCategory.map((row) => (
                  <ProportionRow
                    key={row.category}
                    label={expenseCategoryLabel(row.category)}
                    amount={row.amount}
                    total={data.operatingExpenses}
                    barClassName="bg-primary"
                  />
                ))}
              </ul>
            </section>
          )}
        </div>

        {/* Right: Top Profit Chart & Profit Per Product */}
        <div className="space-y-5 lg:col-span-7">
          {products.length > 0 && <TopProductsProfitChart products={products} />}

          <ProfitProductsSection products={products} />
        </div>
      </div>
    </div>
  );
}
