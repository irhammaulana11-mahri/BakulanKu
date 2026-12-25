import { apiSchema } from '@bakulanku/shared';
import { endpoints } from '@/lib/api/endpoints';

const FAILED = 'Berkas belum bisa dibuat. Coba lagi sebentar lagi.';

/**
 * Downloads a report as an Excel file. The answer is a file, not JSON, so it does not go through the api client; it is the same
 * origin and the same session cookie. Returns an error message to show, or nothing when the file was saved.
 */
export async function downloadExcel(
  endpointPath: string,
  filename: string,
  range: { from: string; to: string } & Record<string, string>,
  doFetch: typeof fetch = (input, init) => fetch(input, init),
): Promise<string | undefined> {
  const query = new URLSearchParams(range).toString();
  let response: Response;
  try {
    response = await doFetch(`/api${endpointPath}?${query}`, { credentials: 'same-origin' });
  } catch {
    return 'Tidak ada sambungan internet. Coba lagi saat sinyal membaik.';
  }
  if (!response.ok) {
    const parsed = apiSchema.errorSchema.safeParse(await response.json().catch(() => undefined));
    return parsed.success ? parsed.data.error.message : FAILED;
  }
  const blob = await response.blob().catch(() => undefined);
  // An empty answer (a proxy page, a cut connection) is not a spreadsheet.
  if (!blob || blob.size === 0) return FAILED;
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  try {
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    // Some mobile browsers read the file after the click returns, so the address is released a little later.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  return undefined;
}

/** Downloads the cash report as an Excel file (`kas-<from>-<to>.xlsx`). */
export function downloadCashExcel(
  storeId: string,
  range: { from: string; to: string },
  doFetch?: typeof fetch,
): Promise<string | undefined> {
  return downloadExcel(
    endpoints.exportCashReport.path.replace(':storeId', encodeURIComponent(storeId)),
    `kas-${range.from}-${range.to}.xlsx`,
    range,
    doFetch,
  );
}

/** Downloads the stock movement report as an Excel file (`stok-<from>-<to>.xlsx`). */
export function downloadStockExcel(
  storeId: string,
  range: { from: string; to: string },
  doFetch?: typeof fetch,
): Promise<string | undefined> {
  return downloadExcel(
    endpoints.exportStockReport.path.replace(':storeId', encodeURIComponent(storeId)),
    `stok-${range.from}-${range.to}.xlsx`,
    range,
    doFetch,
  );
}

/** Downloads the best sellers of a period as an Excel file (`terlaris-<from>-<to>.xlsx`), in the order and source on the screen. */
export function downloadBestSellersExcel(
  storeId: string,
  query: { from: string; to: string; sort: string; source: string },
  doFetch?: typeof fetch,
): Promise<string | undefined> {
  return downloadExcel(
    endpoints.exportBestSellers.path.replace(':storeId', encodeURIComponent(storeId)),
    `terlaris-${query.from}-${query.to}.xlsx`,
    query,
    doFetch,
  );
}

/** Downloads the best sellers of all stalls as an Excel file (`terlaris-semua-lapak-<from>-<to>.xlsx`). */
export function downloadStallsBestSellersExcel(
  storeId: string,
  query: { from: string; to: string; sort: string; source: string },
  doFetch?: typeof fetch,
): Promise<string | undefined> {
  return downloadExcel(
    endpoints.exportStallsBestSellers.path.replace(':storeId', encodeURIComponent(storeId)),
    `terlaris-semua-lapak-${query.from}-${query.to}.xlsx`,
    query,
    doFetch,
  );
}
