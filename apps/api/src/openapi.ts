import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildApp } from './app';
import { contract } from './routes/contract';

export async function renderOpenApi(): Promise<string> {
  const app = await buildApp();
  await app.ready();
  const document = app.swagger();
  await app.close();
  return `${JSON.stringify(document, null, 2)}\n`;
}

const INTRO = `# API BakulanKu (MVP)

> Dibuat otomatis dari \`apps/api/src/routes/contract.ts\` dengan \`pnpm openapi\`. Jangan diedit manual.
> Spesifikasi lengkap (bentuk request/response): [openapi.json](openapi.json).

**Status: kontrak saja.** Semua endpoint memvalidasi input lalu menjawab \`501 belum_tersedia\`.

## Aturan umum

- Prefix \`/v1\`. Web memanggil lewat \`/api/*\` (proxy satu origin).
- Uang: rupiah utuh (integer). Jumlah/berat: string desimal, mis. \`"0.25"\`. Waktu: ISO 8601.
- Galat selalu \`{ "error": { "code": "...", "message": "..." } }\`; \`message\` berbahasa Indonesia.
- Sesi: cookie \`bk_session\` (httpOnly, Secure, SameSite=Lax). Pembeli tanpa akun memakai header \`X-Order-Token\` dari respons pembuatan pesanan.
- \`Idempotency-Key\` wajib untuk membuat pesanan dan pengeluaran, agar kirim ulang saat sinyal buruk tidak membuat data ganda.
- Harga tidak pernah diterima dari pembeli; server menghitung dari \`harga_harian\`.
- Toko yang bukan milik pengguna dijawab \`404\`; anggota tanpa izin dijawab \`403\` dan percobaan aksi sensitif dicatat di audit log.

## Alur pesanan

1. \`POST /stores/{slug}/orders\` → \`baru\`
2. \`POST .../confirm-price\` → \`konfirmasi_harga\`, lalu sistem langsung memindahkan ke \`bayar_saat_ambil\` (MVP)
3. \`POST .../status {disiapkan}\` → \`disiapkan\`
4. \`POST .../status {siap_diambil}\` → \`siap_diambil\`, kode ambil dibuat dan dikirim via WA
5. \`POST .../pickups {code, paymentChannel}\` → \`selesai\`, pembayaran lunas dan satu baris kas dibuat dalam satu transaksi
`;

export function renderApiDoc(): string {
  const tags = [...new Set(contract.map((r) => r.tag))];
  const sections = tags.map((tag) => {
    const rows = contract.filter((r) => r.tag === tag).map((r) => {
      const access = r.permission ? `\`${r.permission}\`` : { public: 'publik', session: 'login', orderToken: 'link pesanan / login', admin: 'admin' }[r.auth];
      return `| \`${r.method} ${r.url.replace(/:(\w+)/g, '{$1}')}\` | ${r.summary} | ${access} |`;
    });
    return `## ${tag}\n\n| Endpoint | Kegunaan | Akses |\n|---|---|---|\n${rows.join('\n')}\n`;
  });
  return `${INTRO}\n${sections.join('\n')}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const docs = path.resolve(import.meta.dirname, '../../../docs');
  writeFileSync(path.join(docs, 'openapi.json'), await renderOpenApi());
  writeFileSync(path.join(docs, 'api.md'), renderApiDoc());
  console.log('Wrote docs/openapi.json and docs/api.md');
}
