import { describe, expect, it } from 'vitest';
import { wordsFor } from '@/lib/terms';

describe('wordsFor', () => {
  it('leaves every text alone for a store that sells goods, or when the kind is not known yet', () => {
    for (const kind of ['sembako', 'sayur_buah', 'lainnya', undefined, null]) {
      expect(wordsFor(kind)('Tambah barang')).toBe('Tambah barang');
    }
  });

  it('says "layanan" for a laundry, in any case, and only for the whole word', () => {
    const say = wordsFor('jasa_laundry');
    expect(say('Tambah barang')).toBe('Tambah layanan');
    expect(say('Rincian Barang (3)')).toBe('Rincian Layanan (3)');
    expect(say('Semua barang habis?')).toBe('Semua layanan habis?');
    expect(say('2 jenis barang dalam bill')).toBe('2 jenis layanan dalam bill');
    expect(say('Barang dagangan')).toBe('Layanan dagangan');
    // A word that only contains the letters is not the word.
    expect(say('Perbarangan')).toBe('Perbarangan');
    expect(say('Catat uang masuk')).toBe('Catat uang masuk');
    // The menu and the page title use the same word.
    expect(say('Produk')).toBe('Layanan');
    expect(say('di menu Produk')).toBe('di menu Layanan');
  });
});
