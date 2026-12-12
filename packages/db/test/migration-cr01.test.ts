/** Upgrades a database holding pre-CR-01 data and checks that nothing is lost or misread. */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
/** The list migration 0002 gives a store; the list for new stores has changed since (0037). */
const CR01_CATEGORIES = ['Sayur & buah', 'Daging, ayam & ikan', 'Bumbu & rempah', 'Telur', 'Beras & tepung', 'Minyak & gula', 'Mi & makanan instan', 'Kopi, teh & minuman', 'Sabun & perawatan diri', 'Kebutuhan rumah tangga', 'Rokok', 'Lainnya'];
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runMigrations } from '../src/migrate';
import { createTestDatabase, type TestDatabase } from './setup';

let t: TestDatabase;
let folder: string;
const warnings: string[] = [];

/** A copy of the migrations folder that stops after the first `count` migrations. */
function migrationsUpTo(count: number) {
  const target = mkdtempSync(path.join(tmpdir(), 'bk-migrations-'));
  cpSync(path.resolve(import.meta.dirname, '../migrations'), target, { recursive: true });
  const journalPath = path.join(target, 'meta/_journal.json');
  const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: unknown[] };
  writeFileSync(journalPath, JSON.stringify({ ...journal, entries: journal.entries.slice(0, count) }));
  return target;
}

const rows = async (text: string) => (await t.owner.pool.query(text)).rows;

beforeAll(async () => {
  folder = migrationsUpTo(2);
  t = await createTestDatabase({ migrationsFolder: folder });
  await t.owner.pool.query(`
    insert into toko (id, slug, nama, jenis_dagangan, no_wa) values
      ('00000000-0000-0000-0000-00000000000a', 'lama-a', 'Lama A', 'sayur_buah', '+6280000000011'),
      ('00000000-0000-0000-0000-00000000000b', 'kosong-b', 'Kosong B', 'sembako', '+6280000000012');
    insert into produk (id, toko_id, nama, kategori, satuan) values
      ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Cabai', 'Bumbu', 'kg'),
      ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'Kangkung', 'sayur & BUAH', 'ikat'),
      ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'Serai', 'bumbu ', 'ikat'),
      ('00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-00000000000a', 'Rokok kretek', 'Warung', 'pak'),
      ('00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-00000000000a', 'Lain', '  ', 'buah'),
      ('00000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-00000000000a', 'Tembakau linting', 'Warung', 'buah');
    insert into pesanan (id, toko_id, nama_pembeli, no_wa_pembeli, sumber, total_perkiraan, token_lacak_hash) values
      ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000000a', 'Bu Sri', '+6280000000013', 'web', 15000, 'x');
    insert into item_pesanan (pesanan_id, toko_id, produk_id, nama_produk, satuan, jumlah_diminta, harga_satuan, subtotal_perkiraan)
      values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000000a',
              '00000000-0000-0000-0000-000000000001', 'Cabai', 'kg', 0.25, 60000, 15000);
  `);
  await runMigrations(t.ownerUrl, { onWarning: (message) => warnings.push(message) });
});
afterAll(async () => {
  await t?.drop();
  if (folder) rmSync(folder, { recursive: true, force: true });
});

const product = async (name: string) => (await rows(`
  select p.jenis, p.satuan, p.tembakau, p.lacak_stok, k.nama as kategori
  from produk p left join kategori k on k.id = p.kategori_id where p.nama = '${name}'`))[0];

describe('CR-01 catalog migration on existing data', () => {
  it('turns kg products into weigh goods and everything else into counted goods', async () => {
    expect(await product('Cabai')).toMatchObject({ jenis: 'timbang', satuan: 'kg', lacak_stok: false, tembakau: false });
    expect(await product('Kangkung')).toMatchObject({ jenis: 'satuan', satuan: 'ikat' });
  });

  it('maps old category text, ignoring case and spaces, and keeps unknown ones', async () => {
    expect((await product('Kangkung'))!.kategori).toBe('Sayur & buah');
    expect((await product('Cabai'))!.kategori).toBe('Bumbu');
    expect((await product('Serai'))!.kategori).toBe('Bumbu');
    expect((await product('Lain'))!.kategori).toBe('Lainnya');
  });

  it('gives every existing store the default categories', async () => {
    const names = (await rows(`select nama from kategori where toko_id = '00000000-0000-0000-0000-00000000000b' order by urutan`))
      .map((row) => row.nama);
    expect(names).toEqual(CR01_CATEGORIES);
  });

  it('flags cigarettes, and reports each one for review', async () => {
    expect(await product('Rokok kretek')).toMatchObject({ kategori: 'Rokok', tembakau: true });
    expect(warnings.join('\n')).toContain('Rokok kretek');
    expect(await rows(`select objek_id, peran_pelaku from audit_log where aksi = 'produk.ditandai_tembakau' order by objek_id`))
      .toEqual([
        { objek_id: '00000000-0000-0000-0000-000000000004', peran_pelaku: 'sistem' },
        { objek_id: '00000000-0000-0000-0000-000000000006', peran_pelaku: 'sistem' },
      ]);
    // No leftover category for the cigarette's old text.
    expect(await rows(`select 1 from kategori where nama = 'Warung'`)).toEqual([]);
  });

  it('renames a cigarette "pak" to "bungkus", and switches off other units for review', async () => {
    expect(await product('Rokok kretek')).toMatchObject({ satuan: 'bungkus' });
    expect(await rows(`select nama, aktif from produk where tembakau order by nama`)).toEqual([
      { nama: 'Rokok kretek', aktif: true }, { nama: 'Tembakau linting', aktif: false },
    ]);
    expect(warnings.join('\n')).toContain('Tembakau linting');
    expect(await rows(`select objek_id from audit_log where aksi = 'produk.dinonaktifkan_tembakau'`))
      .toEqual([{ objek_id: '00000000-0000-0000-0000-000000000006' }]);
  });

  it('creates exactly one base unit per product', async () => {
    expect(await rows(`
      select p.nama from produk p left join produk_satuan u on u.produk_id = p.id
      group by p.id having count(u.id) <> 1
        or not bool_and(u.dasar and u.isi = 1 and u.nama = p.satuan and u.harga is null)`)).toEqual([]);
  });

  it('starts every existing product with an empty stock balance and no movements', async () => {
    expect(await rows(`
      select p.nama from produk p left join produk_stok b on b.produk_id = p.id
      where b.produk_id is null or b.stok <> 0 or b.nilai_stok <> 0 or b.toko_id <> p.toko_id`)).toEqual([]);
    expect(await rows(`select 1 from stok_mutasi`)).toEqual([]);
  });

  it('treats old order lines as base units without substitutes, and keeps auto-accept off', async () => {
    expect(await rows(`select isi_dasar, boleh_diganti, menggantikan_item_id, persetujuan, produk_satuan_id from item_pesanan`))
      .toEqual([{ isi_dasar: '1.000', boleh_diganti: false, menggantikan_item_id: null, persetujuan: null, produk_satuan_id: null }]);
    expect(await rows(`select 1 from toko where terima_otomatis`)).toEqual([]);
  });

  it('leaves existing order lines untouched', async () => {
    expect(await rows(`select satuan, jumlah_diminta, harga_satuan, subtotal_perkiraan from item_pesanan`))
      .toEqual([{ satuan: 'kg', jumlah_diminta: '0.250', harga_satuan: '60000', subtotal_perkiraan: '15000' }]);
  });
});
