# Security Findings

## SEC-01 — Staging, restore, dan pentest belum terbukti

- Status: STILL_OPEN; severity P0 sebagai release gate; relasi baseline SEC-01.
- Bukti: `docs/audit/staging/CHECKLIST.md` berisi prasyarat dan kolom hasil yang belum diisi sebagai hasil staging aktual; tidak ada laporan pentest independen dalam inventaris audit. Berkas deploy sendiri bukan bukti pemasangan.
- Dampak: TLS/proxy, role database, backup, restore, firewall, systemd, dan perilaku produksi belum diverifikasi.
- Rekomendasi: PO/human menjalankan staging checklist, `deploy/check.sh`, `deploy/restore-test.sh`, lalu pentest independen. Jangan klaim siap pilot sebelum temuan kritis/tinggi ditutup dan hasil ditandatangani PO.

## MAP-01 — Tile map dan disclosure pihak ketiga

- Status: STILL_OPEN pada `f4ced91`; severity P1 compliance/privacy; relasi audit internal 15 Desember.
- Bukti: `apps/web/src/components/cari/stores-map.tsx:119–123` meminta `https://mt{s}.google.com/vt/...` dengan attribution Google Maps, bukan API resmi berbasis key. Kebijakan privasi dan CSP harus konsisten dengan pihak ketiga yang benar-benar dipanggil.
- Catatan versi: `origin/main` yang lebih baru memiliki commit yang mengganti tile ke OpenStreetMap; perubahan itu tidak ada pada HEAD yang diaudit dan tidak boleh dianggap bagian hasil ini.
- Rekomendasi: PO pilih provider; gunakan endpoint yang sesuai ketentuan dan update CSP/privacy, lalu uji network dan attribution.

## BE-01 dan BE-03

BE-01 menyentuh re-auth dan audit untuk blokir nomor; BE-03 menyentuh SSRF guard pada endpoint WAZAP. Keduanya memerlukan review keamanan tersendiri; perubahan auth/permission/worker gateway tidak boleh dicampur dengan UI.

## Kontrol yang tidak dinyatakan gagal

Static review menemukan cookie/session, zod contract, masking log, file storage privat, dan konfigurasi secret tidak menunjukkan regresi baru. Ini bukan pentest, bukan verifikasi server, dan bukan jaminan keamanan.

