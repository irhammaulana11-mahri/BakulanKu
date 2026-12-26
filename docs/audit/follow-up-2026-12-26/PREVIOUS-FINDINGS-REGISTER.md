# Previous Findings Register

Status berikut direkonsiliasi dari laporan `docs/audit/follow-up-2026-12-15/`, audit baseline, dan source pada HEAD `4894af3`. `NOT_RECHECKED` berarti belum ada bukti baru yang cukup; bukan berarti selesai.

| ID lama | Status | Bukti ringkas pada audit ini |
|---|---|---|
| BL-01 | UNVERIFIABLE | `pnpm check` terhenti oleh pembatasan listener localhost; determinisme pada host normal belum terbukti. |
| BL-02 | NOT_RECHECKED | Tes CLI admin tidak diulang terpisah. |
| BL-03 | PARTIALLY_RESOLVED | Banyak route baru aktif, tetapi seluruh placeholder/klaim belum diverifikasi visual menyeluruh. |
| BL-04 | PARTIALLY_RESOLVED | Source dan handoff masih memiliki status historis yang berbeda; lihat `DOCUMENTATION-STATUS.md`. |
| BL-05 | STILL_OPEN | Branch/worktree lain tetap ada menurut `git worktree list`; audit tidak membersihkan apa pun. |
| BL-06 | SUPERSEDED | Keputusan PO memakai gerbang lokal, bukan CI GitHub. |
| BL-07 | PARTIALLY_RESOLVED | Keputusan PWA online-first konsisten pada instruksi aktif; verifikasi Android lanjutan belum lengkap. |
| BL-08 | UNVERIFIABLE | Perbedaan port/environment lokal tidak dinilai sebagai isu produksi dari checkout ini. |
| UX-01 | PARTIALLY_RESOLVED | Perbaikan responsive ada di histori, tetapi screenshot delta tidak diambil pada audit ini. |
| UX-02 | PARTIALLY_RESOLVED | Halaman koordinator sudah dihapus dari route build; audit visual semua navigasi belum dilakukan. |
| UX-03 | PARTIALLY_RESOLVED | Laundry dan fitur baru tampil di source; keselarasan semua klaim dengan `canUse()` belum dibuktikan menyeluruh. |
| UX-04 | NOT_RECHECKED | Tidak ada pengujian screenshot desktop baru. |
| UX-05 | PARTIALLY_RESOLVED | PWA online-first dan fallback diuji historis; perangkat 2–3 GB dan transaksi offline tetap belum terbukti. |
| UX-06 | NOT_RECHECKED | Tidak menjalankan browser console audit. |
| UX-07 | NOT_RECHECKED | Belum ada audit kepadatan visual delta. |
| UX-08 | NOT_RECHECKED | Loading/error/empty state tidak diperiksa menyeluruh. |
| UX-09 | RESOLVED_VERIFIED | Hex inline lama pada marker peta tidak ditemukan pada source saat ini; verifikasi visual tetap belum dilakukan. |
| SEC-01 | STILL_OPEN | Pentest independen belum tersedia; staging result 15 Desember tidak membuktikan pentest. |
| SEC-02 | SUPERSEDED | QRIS otomatis/webhook bukan scope fitur aktif menurut keputusan produk. |
| SEC-03 | SUPERSEDED | Koordinator pasar dihapus; slug tetap dicadangkan. |
| SEC-04 | RESOLVED_VERIFIED | Idle/max age/re-auth ada di kode dan tes; server runtime tidak diverifikasi pada audit ini. |
| SEC-05 | SUPERSEDED | Digantikan gerbang lokal sesuai keputusan PO. |
| SEC-06 | PARTIALLY_RESOLVED | Rate limit ada pada banyak kontrak; cakupan perilaku runtime belum lengkap. |
| SEC-07 | PARTIALLY_RESOLVED | Halaman privasi ada; verifikasi kontrak pihak ketiga dan review legal belum selesai. |
| SEC-08 | STILL_OPEN | Hygiene artefak/branch tetap memerlukan keputusan pemilik; audit tidak menghapus apa pun. |
| AND-00 | RESOLVED_VERIFIED | Strategi pilot Android = PWA online-first konsisten. |
| A-20 | PARTIALLY_RESOLVED | Bukti perangkat murah 2–3 GB belum ada. |
| A-21 | RESOLVED_VERIFIED (scope diuji) | Fallback offline bukan transaksi offline; jangan memperluas klaim. |
| A-22 | PARTIALLY_RESOLVED | Uji paket/perangkat dan alur lengkap belum menyeluruh. |
| BE-01 | RESOLVED_VERIFIED | `toko.blokir_nomor` sudah sensitive, owner-only, dan ada re-auth/audit. |
| BE-02 | NOT_RECHECKED | Jalur penolakan lama tidak diaudit ulang secara runtime pada sesi ini. |
| BE-03 | RESOLVED_VERIFIED (kode) | `buildWazap` kini menerima `fetch: guarded`; verifikasi provider nyata tetap di luar scope. |
| BE-04 | RESOLVED_VERIFIED (kode/staging lama) | nginx memiliki lokasi upload 8 MB; ukuran kamera dan deploy commit terbaru belum diuji ulang. |
| MAP-01 | RESOLVED_VERIFIED (kode) | Marker map tidak lagi memakai tile Google tidak resmi pada source aktif; review privasi pihak ketiga tetap perlu. |
| DB-01 | STILL_OPEN / ditahan | `webhook_event` belum menjadi jalur webhook aktif dan hardening ditunda ke scope webhook. |
| DB-02 | STILL_OPEN / defense-in-depth | Migrasi memakai `ENABLE RLS`, bukan `FORCE RLS`; role runtime bukan owner tabel. |
| DB-03 | NOT_RECHECKED | Inventaris indeks FK tidak dihitung ulang. |

Temuan baru `DA-BE-001` dan `DA-BE-002` tidak menggantikan temuan lama di atas.
