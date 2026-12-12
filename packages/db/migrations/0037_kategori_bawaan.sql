-- A new store starts with the categories of a kelontong stall that sells both retail and wholesale (PO list, 12 Des 2026), next to
-- the two fresh-market ones. Stores that exist keep what they have: nothing is renamed, moved or deleted, and the owner adds more.
-- Same list as DEFAULT_CATEGORIES in packages/shared; a test compares them.
CREATE OR REPLACE FUNCTION buat_kategori_bawaan(p_toko uuid) RETURNS void
LANGUAGE sql SET search_path = public, pg_temp AS $$
  INSERT INTO kategori (toko_id, nama, urutan, tembakau)
  SELECT p_toko, bawaan.nama, bawaan.urutan, bawaan.nama = 'Rokok & tembakau'
  FROM unnest(ARRAY['Sayur & buah', 'Daging, ayam & ikan', 'Sembako & curah', 'Mie instan & makanan kering', 'Bumbu dapur & bahan masakan', 'Minuman & sachet', 'Minuman dingin', 'Jajanan & snack', 'Rokok & tembakau', 'Kebersihan diri', 'Kebersihan rumah', 'Perlengkapan bayi', 'Plastik & perlengkapan warung', 'Obat-obatan & gas', 'Lainnya'])
    WITH ORDINALITY AS bawaan(nama, urutan)
  ON CONFLICT DO NOTHING
$$;
