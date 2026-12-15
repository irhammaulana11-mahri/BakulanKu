# Frontend Findings

Tidak ada temuan `DA-FE-*` baru. Recheck statis menemukan temuan historis FE-01 masih terlihat:

## FE-01 — Hex warna tertanam pada komponen peta

- Status: STILL_OPEN; severity P3; relasi audit internal 15 Desember.
- Bukti: `apps/web/src/components/cari/stores-map.tsx:30–34` memuat `#B5562E`, `#5C6B3A`, `#8F3F1E`, `#FFFFFF`, `#2B2118`, dan `#E7DCC6`; baris 42, 59–60 juga memuat warna inline. Ini melanggar aturan desain project bahwa komponen tidak menulis hex.
- Dampak: perubahan token tidak konsisten dan sulit dipelihara. Pada HEAD ini juga masih ada tile Google yang dibahas sebagai MAP-01, bukan temuan baru.
- Rekomendasi: pindahkan warna dan gaya ke class/token global; pertahankan CSP tanpa inline style; tambahkan test static untuk mencegah hex pada komponen.

Placeholder, klaim fitur, responsive, loading/error state, dan PWA diberi status `PARTIALLY_RESOLVED` atau `NOT_RECHECKED` di register karena audit ini tidak menjalankan browser dan tidak mengambil screenshot baru.

