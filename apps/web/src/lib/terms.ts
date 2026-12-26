/**
 * The words a store's own screens use. A laundry sells services, so its screens say "layanan" where the others say "barang";
 * everything else (lapak, toko, uang masuk) is the same for everyone. The kind of store comes from /me (`goodsCategory`).
 */
export const isServiceStore = (goodsCategory: string | null | undefined) => goodsCategory === 'jasa_laundry';

/** Gives back a function that says a screen text in the words of that kind of store. Whole words only, so "Perbarangan" stays. */
export function wordsFor(goodsCategory: string | null | undefined): (text: string) => string {
  if (!isServiceStore(goodsCategory)) return (text) => text;
  return (text) => text.replace(/\b([Bb])arang\b/g, (_, first: string) => `${first === 'B' ? 'L' : 'l'}ayanan`).replace(/\bProduk\b/g, 'Layanan');
}
