# Remediation Backlog

| Urutan | ID | Prioritas | Pemilik yang disarankan | Tindakan | Bukti selesai |
|---|---|---|---|---|---|
| 1 | DA-BE-002 | P1 | BK-BE, review PO bila menyentuh schema/API | Tetapkan sumber kebenaran waktu selesai manual/otomatis dan perbarui estimasi setelah mutasi isi bill/substitusi. | Tes empat skenario di temuan; kontrak/API dan UI menampilkan waktu final yang benar. |
| 2 | DA-BE-001 | P1 | BK-BE | Hapus jalur `return null` yang menelan error tak terduga; pertahankan pemetaan `Refused`. | Tes error non-`Refused`, respons 5xx, dan regresi export. |
| 3 | SEC-01 | P0 gerbang pilot | PO/human + pentester independen | Jalankan staging/check/restore pada commit target dan pentest independen. | Bukti W-02/W-03 bertanggal, temuan kritis/tinggi ditutup dan diretest. |
| 4 | DB-01/DB-02/DB-03 | P2/P3 | BK-BE/DB setelah persetujuan PO | Hardening webhook saat scope webhook aktif, evaluasi FORCE RLS, dan hitung indeks FK berdasarkan beban nyata. | Migrasi terpisah, tes RLS/performance, review PO. |
| 5 | UX-01–UX-08, A-20/A-22 | P2 | BK-QA/PO | Jalankan visual QA dan uji perangkat Android murah untuk fitur laundry/shift/terlaris. | Screenshot/video/log perangkat dan hasil tertulis. |

Semua rekomendasi masih menunggu review Product Owner sebelum diberikan kepada agent implementasi. Audit ini tidak mengubah source atau mengerjakan backlog.
