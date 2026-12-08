# W-16: verifikasi CI GitHub dan Semgrep

Disusun BK-ORCH, 8 Desember 2026. **Product Owner memverifikasi status CI dan Semgrep**; agen hanya menyiapkan dokumentasi hasil (`gh` tidak terpasang dan agen tidak mengakses akun GitHub). Sumber: `.github/workflows/ci.yml`.

Isi bagian "Hasil" dari halaman Actions repo `irhammaulana11-mahri/BakulanKu`. Jangan menempelkan token atau secret.

## Yang diperiksa

| # | Periksa | Cara | Hasil | Bukti (tautan/tangkapan) |
|---|---|---|---|---|
| 1 | Run terakhir di `main` untuk commit `286bf46` (atau yang terbaru) | Actions → CI → filter branch `main` | | |
| 2 | Job `semgrep` hijau (Semgrep 1.188.0, `--error`, rule set: javascript, typescript, nodejs, react, owasp-top-ten, sql-injection, secrets, github-actions) | buka job → log akhir | | |
| 3 | Job `check` hijau: `pnpm check` + `pnpm audit --prod --audit-level high` | log langkah | | |
| 4 | Langkah "Browser tests (360px, touch targets, axe)" hijau | log | | |
| 5 | Langkah "End-to-end journeys" (e2e:full) hijau | log | | |
| 6 | Apakah `pnpm check` pernah gagal acak di CI (typecheck vs build)? Lihat BL-01 di `BASELINE.md` | riwayat run | | |
| 7 | Proteksi branch `main`: wajib PR + status check `check` dan `semgrep` wajib lulus | Settings → Branches | | |
| 8 | Dependabot: 4 PR terbuka (checkout 7.0.1, setup-node 7.1.0, upload-artifact 7.0.2, pnpm/action-setup 6.1.1): keputusan merge/tutup | Pull requests | | |
| 9 | Aksi di workflow ditautkan ke SHA tetap (benar untuk saat ini); catat bila PR dependabot mengubahnya | `ci.yml` | | |

## Aturan mencatat
- Hijau/merah ditulis apa adanya, beserta nomor run dan tanggal.
- Jika run terakhir merah atau tidak ada: itu menjadi temuan P1 baru, bukan dihapus dari catatan.
- Hasil diringkas ke `docs/handoff.md` oleh ORCH (bukan oleh agen lain).

## Hasil (diisi PO)

| Tanggal | Nomor run / commit | Semgrep | check | e2e | e2e-full | Catatan |
|---|---|---|---|---|---|---|
| | | | | | | |

## Temuan 8 Desember 2026

Run di PR #8 sampai #13 gagal tanpa menjalankan langkah apa pun. Anotasi GitHub: *"The job was not started because your account is locked due to a billing issue."* (`check` dan `semgrep`, 2 sampai 3 detik). Status W-16: **belum terverifikasi**. Tindakan PO: perbaiki penagihan di GitHub, lalu jalankan ulang job; hasilnya dicatat di sini.

## Keputusan PO 8 Desember 2026: tanpa CI GitHub

Syarat "lulus di CI" diganti gerbang lokal `scripts/check-local.sh` (hanya memakai pnpm dan Playwright yang sudah ada). Laporan per commit ditulis dengan `--record` ke `docs/audit/ci/local-runs/`. Semgrep dijalankan manual dengan alat yang sudah ada di luar repo (`BakulanKu-tools/semgrep-venv`, Semgrep 1.188.0, konfigurasi sama dengan `ci.yml`); hasil terakhir pada `main`: 0 temuan setelah PR #18. Keputusan lanjutan PO (8 Des 2026): `.github/workflows/ci.yml` dihapus dan Semgrep dilepas dari gerbang pilot (alat dan hasil terakhir tetap bisa dijalankan manual bila diinginkan). Entri `github-actions` di `.github/dependabot.yml` ikut dihapus; PR Dependabot untuk Actions (#4 sampai #7) tidak lagi relevan.
