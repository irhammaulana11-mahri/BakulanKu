# Database Findings

Tidak ada temuan `DA-DB-*` baru yang terpisah dari register historis.

## DB-01 — `webhook_event` belum memiliki RLS

- Status: STILL_OPEN/ditahan; severity P2 untuk future webhook, bukan blocker scope QRIS statis.
- Bukti: `packages/db/migrations/0000_schema.sql:310–315` membuat tabel; `0001_security.sql:45–49,66` memberi SELECT/INSERT/DELETE ke role aplikasi, tetapi tidak terlihat `ALTER TABLE webhook_event ENABLE ROW LEVEL SECURITY` pada migrasi tersebut. Kode API saat ini tidak memiliki route webhook aktif.
- Rekomendasi: saat W-08 disetujui, pilih model tenant/worker yang benar, tambahkan RLS atau cabut grant aplikasi, dan buat tes idempotensi/isolasi. PO approval required.

## DB-02/DB-03

Migrasi 0000–0047 dan journal terbaru 0047 diinventarisasi. Temuan historis bahwa RLS memakai `ENABLE` tanpa `FORCE` serta beberapa foreign key tidak memiliki indeks tetap menjadi defense-in-depth/performance backlog; tidak ada probing DB baru karena audit melarang migrasi dan database mutation.

Kontrol append-only, fungsi `SECURITY DEFINER`, transaksi bisnis, dan tenant isolation tidak dinyatakan gagal hanya dari pembacaan statis ini; bukti runtime lengkap tetap berada pada test suite dan environment staging.

