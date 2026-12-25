import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildApp } from './app';
import { contract } from './routes/contract';

export async function renderOpenApi(): Promise<string> {
  const app = await buildApp();
  await app.ready();
  const document = app.swagger() as unknown as { paths: Record<string, Record<string, { responses: Record<string, unknown> }>> };
  await app.close();
  // A download has no JSON schema to derive, so its success answer is written here from the contract.
  for (const route of contract.filter((r) => r.success.file)) {
    const operation = document.paths[route.url.replace(/:(\w+)/g, '{$1}')]?.[route.method.toLowerCase()];
    if (operation) {
      operation.responses[String(route.success.status)] = {
        description: 'Berkas untuk diunduh',
        content: { [route.success.file!.contentType]: { schema: { type: 'string', format: 'binary' } } },
      };
    }
  }
  return `${JSON.stringify(document, null, 2)}\n`;
}

const INTRO = `# API BakulanKu (MVP)

> Dibuat otomatis dari \`apps/api/src/routes/contract.ts\` dengan \`pnpm openapi\`. Jangan diedit manual.
> Spesifikasi lengkap (bentuk request/response): [openapi.json](openapi.json).

**Status:** sudah berjalan: login, pendaftaran pedagang dan verifikasi admin, kategori, produk, stok, harga harian, toko publik dan katalog, pesanan pembeli (buat, lihat, batalkan), jawaban barang pengganti, pesanan di sisi pedagang (papan, terima, konfirmasi harga, status, batal, selesai dengan kode ambil), pengeluaran, buku kas, dan pengaturan toko. Endpoint lain sudah dijaga, lalu menjawab \`501 belum_tersedia\`.

## Aturan umum

- Prefix \`/v1\`. Web memanggil lewat \`/api/*\` (proxy satu origin).
- Uang: rupiah utuh (integer). Jumlah/berat: string desimal, mis. \`"0.25"\`. Waktu: ISO 8601.
- Galat selalu \`{ "error": { "code": "...", "message": "..." } }\`; \`message\` berbahasa Indonesia.
- Sesi: cookie \`__Host-bk_session\` (httpOnly, Secure, SameSite=Lax). Pembeli tanpa akun memakai header \`X-Order-Token\` dari respons pembuatan pesanan.
- \`Idempotency-Key\` wajib untuk membuat pesanan, pengeluaran, dan perubahan stok, agar kirim ulang saat sinyal buruk tidak membuat data ganda.
- Harga tidak pernah diterima dari pembeli. Satuan dasar barang timbang dan satuan memakai \`harga_harian\`; satuan lain dan semua barang kemasan memakai harga di produk. Harga grosir berlaku per baris, hanya bila lebih murah.
- Stok selalu dalam satuan dasar. Publik hanya mendapat \`available\` ya/tidak, tanpa angka stok atau modal.
- Rokok/tembakau tidak tampil di katalog publik dan ditolak di pesanan online; satuannya hanya \`bungkus\`, \`slop\`, \`dus\`.
- Multi-satuan dan harga grosir mulai paket Pedagang; paket Pemula maksimal 100 produk.
- Akses diperiksa sebelum isi request dibaca, berurutan: tanpa sesi \`401 perlu_masuk\` (admin dan karyawan hanya punya satu sesi aktif: sesi yang diganti oleh masuk di perangkat lain mendapat \`401 sesi_diganti\` satu kali); bukan admin \`403 tidak_diizinkan\`; toko yang bukan tempat pengguna bekerja \`404 toko_tidak_ditemukan\`; tanpa izin \`403 tidak_diizinkan\` (percobaan aksi sensitif dicatat di audit log); fitur di luar paket \`403 fitur_paket\`; aksi sensitif (pembatalan atau koreksi transaksi, stok opname, ubah rekening, pasang atau lepas WhatsApp lapak, kelola karyawan) tanpa konfirmasi kode WhatsApp yang masih segar \`403 reauth_required\`. Untuk melanjutkan: \`POST /auth/reauth/request\`, lalu \`POST /auth/reauth/verify\`, lalu ulangi aksinya (berlaku beberapa menit untuk sesi itu saja; permintaan yang hanya meminta konfirmasi tidak dicatat sebagai penolakan di audit log).
- Request yang mengubah data dari situs lain ditolak \`403 asal_tidak_diizinkan\`.

## Alur pesanan

1. \`POST /stores/{slug}/orders\` → \`baru\`. Bila toko mengaktifkan terima otomatis, semua barang kemasan, dan stok cukup, langsung diterima.
2. Dari \`baru\`, pedagang memilih:
   - \`POST .../accept\` (hanya bila \`canAcceptDirectly\`) → \`bayar_saat_ambil\` / \`menunggu_bayar\`, total memakai harga saat pesanan dibuat; atau
   - \`POST .../confirm-price\` → \`konfirmasi_harga\`. Tanpa pengganti, sistem langsung meneruskan. Bila semua barang habis, pesanan dibatalkan sistem.
3. Bila ada pengganti, pesanan menunggu \`POST /orders/{orderId}/substitutions\`. Setelah semua dijawab, pesanan lanjut (atau batal bila tidak ada barang tersisa). Pedagang bisa menarik tawaran yang tidak dijawab.
4. \`POST .../status {disiapkan}\` → \`disiapkan\`
5. \`POST .../status {siap_diambil}\` → \`siap_diambil\`, kode ambil dibuat dan dikirim via WA
6. \`POST .../pickups {code, paymentChannel}\` → \`selesai\`: pembayaran, kas, stok, dan HPP dicatat dalam satu transaksi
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
