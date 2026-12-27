import { formatRupiah } from '@bakulanku/shared';
import { Package } from 'lucide-react';
import { TablePagination, useClientPagination } from '@/components/admin/table-pagination';
import { useWide } from '@/components/admin/use-wide';
import { StatusBlock } from '@/components/ui/status-block';
import type { ProfitData } from './profit-report-body';

/** Profit per product, as a table on wide screens and a list on phones. */
export function ProfitProductsSection({ products }: { products: ProfitData['products'] }) {
  const wide = useWide();
  const pagedProducts = useClientPagination(products, 10);

  return (
          <section aria-labelledby="barang" className="overflow-hidden rounded-2xl border bg-card shadow-card">
          <div className="flex items-center gap-2 border-b bg-card px-5 py-4">
            <Package aria-hidden className="size-4 text-primary-strong" />
            <div>
              <h2 id="barang" className="text-base font-extrabold">Untung tiap barang</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Paling banyak 20 barang dengan untung terbesar yang modalnya diketahui.
              </p>
            </div>
          </div>

          {products.length === 0 ? (
            <div className="p-4">
              <StatusBlock
                kind="empty"
                title="Belum ada data untung per barang"
                description="Catat kulakan dan transaksi penjualan untuk melihat perbandingan untung per barang."
              />
            </div>
          ) : (
            <>
              {wide ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <caption className="sr-only">Untung tiap barang</caption>
                    <thead className="border-b bg-surface">
                      <tr>
                        <th scope="col" className="px-4 py-3 text-xs font-bold text-muted-foreground">Barang</th>
                        <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Penjualan</th>
                        <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Modal</th>
                        <th scope="col" className="px-4 py-3 text-right text-xs font-bold text-muted-foreground">Untung</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {pagedProducts.pageItems.map((row) => (
                        <tr key={row.productName} className="transition-colors hover:bg-surface/80">
                          <td className="px-4 py-3 text-sm font-bold">{row.productName}</td>
                          <td className="px-4 py-3 text-right text-sm tabular-nums whitespace-nowrap">{formatRupiah(row.sales)}</td>
                          <td className="px-4 py-3 text-right text-sm tabular-nums text-muted-foreground whitespace-nowrap">
                            {formatRupiah(row.costOfGoods)}
                          </td>
                          <td className={row.profit < 0 ? 'px-4 py-3 text-right text-sm font-extrabold tabular-nums text-primary-strong whitespace-nowrap' : 'px-4 py-3 text-right text-sm font-extrabold tabular-nums text-success-strong whitespace-nowrap'}>
                            {formatRupiah(row.profit)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <ul className="divide-y">
                  {pagedProducts.pageItems.map((row) => (
                    <li key={row.productName} className="flex items-start justify-between gap-3 p-4">
                      <span>
                        <span className="block font-bold">{row.productName}</span>
                        <span className="block text-xs text-muted-foreground">
                          Jual {formatRupiah(row.sales)} · modal {formatRupiah(row.costOfGoods)}
                        </span>
                      </span>
                      <span className={row.profit < 0 ? 'font-extrabold tabular-nums text-primary-strong' : 'font-extrabold tabular-nums text-success-strong'}>
                        {formatRupiah(row.profit)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <TablePagination
                embedded
                page={pagedProducts.page}
                pageSize={pagedProducts.pageSize}
                totalPages={pagedProducts.totalPages}
                totalItems={pagedProducts.totalItems}
                startIndex={pagedProducts.startIndex}
                endIndex={pagedProducts.endIndex}
                onPageChange={pagedProducts.setPage}
                onPageSizeChange={pagedProducts.setPageSize}
              />
            </>
          )}
          </section>
  );
}
