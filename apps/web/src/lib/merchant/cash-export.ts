import { apiSchema } from '@bakulanku/shared';
import { endpoints } from '@/lib/api/endpoints';

const FAILED = 'Berkas belum bisa dibuat. Coba lagi sebentar lagi.';

/**
 * Downloads the cash report as an Excel file. The answer is a file, not JSON, so it does not go through the api client; it is the same
 * origin and the same session cookie. Returns an error message to show, or nothing when the file was saved.
 */
export async function downloadCashExcel(storeId: string, range: { from: string; to: string }, doFetch: typeof fetch = (input, init) => fetch(input, init)): Promise<string | undefined> {
  const query = new URLSearchParams(range).toString();
  let response: Response;
  try {
    response = await doFetch(`/api${endpoints.exportCashReport.path.replace(':storeId', encodeURIComponent(storeId))}?${query}`, { credentials: 'same-origin' });
  } catch {
    return 'Tidak ada sambungan internet. Coba lagi saat sinyal membaik.';
  }
  if (!response.ok) {
    const parsed = apiSchema.errorSchema.safeParse(await response.json().catch(() => undefined));
    return parsed.success ? parsed.data.error.message : FAILED;
  }
  const blob = await response.blob().catch(() => undefined);
  if (!blob) return FAILED;
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = `kas-${range.from}-${range.to}.xlsx`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return undefined;
}
