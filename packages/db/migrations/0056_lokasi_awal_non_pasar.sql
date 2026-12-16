-- Isian awal lokasi untuk pedagang di luar pasar (pinggir jalan, ruko, kios), supaya mereka punya pilihan saat mendaftar.
-- Satu pasang per kota yang sudah punya lokasi, ditambah Kraksaan. Aman dijalankan ulang: tidak menambah yang sudah ada.
INSERT INTO "pasar" ("nama", "kota")
SELECT n.nama, k.kota
FROM (SELECT DISTINCT "kota" AS kota FROM "pasar" UNION SELECT 'Kraksaan') k
CROSS JOIN (VALUES ('Pinggir jalan'), ('Ruko atau kios')) AS n(nama)
WHERE NOT EXISTS (
  SELECT 1 FROM "pasar" p WHERE lower(btrim(p."nama")) = lower(n.nama) AND lower(btrim(p."kota")) = lower(btrim(k.kota))
);
