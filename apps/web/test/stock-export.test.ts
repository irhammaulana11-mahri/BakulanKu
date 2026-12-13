import { describe, expect, it } from 'vitest';
import { downloadStockExcel } from '@/lib/merchant/cash-export';

const range = { from: '2026-12-01', to: '2026-12-10' };
const answer = (status: number, body: unknown) => (async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('downloadStockExcel', () => {
  it('asks the stock export route of this store for this period, with the session cookie', async () => {
    let seen: { url: string; init?: RequestInit } | undefined;
    await downloadStockExcel('abc-1', range, (async (url: string, init?: RequestInit) => { seen = { url, init }; return new Response('{}', { status: 403 }); }) as unknown as typeof fetch);
    expect(seen?.url).toBe('/api/v1/merchant/stores/abc-1/stock/export?from=2026-12-01&to=2026-12-10');
    expect(seen?.init?.credentials).toBe('same-origin');
  });

  it('shows the server\'s own message when it refuses', async () => {
    expect(await downloadStockExcel('s', range, answer(403, { error: { code: 'fitur_paket', message: 'Fitur ini ada di paket Juragan.' } }))).toBe('Fitur ini ada di paket Juragan.');
  });

  it('says something usable when the answer is not an error message, and when there is no connection', async () => {
    expect(await downloadStockExcel('s', range, answer(502, '<html>bad gateway</html>'))).toContain('Berkas belum bisa dibuat');
    expect(await downloadStockExcel('s', range, (async () => { throw new TypeError('network'); }) as unknown as typeof fetch)).toContain('Tidak ada sambungan');
  });
});
