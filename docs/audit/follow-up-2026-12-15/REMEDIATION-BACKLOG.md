# Remediation Backlog

## Siap diberikan kepada agent implementasi setelah PO mengonfirmasi scope

| Item | Lead | Area/PR yang disarankan | Dependensi | PO approval | Acceptance criteria |
|---|---|---|---|---|---|
| BE-02 | BK-BE | audit rejection pada cancel order/stock adjustment | review handler + tests | Tidak, tetapi review audit | penolakan bisnis membuat audit row `ditolak` tanpa perubahan data |
| FE-01 | BK-FE | design token peta | token global | Tidak | tidak ada hex pada komponen; CSP dan visual test lulus |
| BL-01/BL-02 | BK-QA/BK-ORCH | quality gate/test isolation | host normal | Tidak | `pnpm check` stabil 3–5 kali dan hasil tercatat |
| UX-02/UX-03 | BK-FE/BK-ORCH | placeholder/claim inventory | keputusan fitur aktif | Ya bila klaim paket berubah | tidak ada klaim aktif yang belum ada; deep link punya state jujur |

## Menunggu keputusan/akses manusia

| Item | Lead | Perubahan | Dependensi | PO approval |
|---|---|---|---|---|
| BE-04 | BK-SEC/PO | nginx upload limit khusus | staging + payload 5 MB | Ya, deploy |
| MAP-01 | BK-FE/BK-ORCH | provider tile, CSP, privacy | provider/legal decision | Ya |
| BE-01 | BK-BE/BK-SEC | permission sensitive, re-auth, RLS policy | PR auth/security | Ya |
| BE-03 | BK-BE/BK-SEC | guarded fetch/allowlist WAZAP | provider endpoint decision | Ya |
| DB-01/02 | BK-DB | RLS/grant/defense in depth | webhook scope | Ya, schema |
| SEC-01 | PO | staging, restore, pentest | server/secret/perangkat | Ya/human |
| UX-05/A-20/A-22 | BK-QA/PO | uji PWA HP 2–3 GB dan API/package | perangkat/staging | Ya untuk pilot |

## Pemisahan PR

Deploy, auth/permission, schema/RLS, provider peta/privacy, dan pembayaran tidak boleh digabung dengan PR kosmetik atau redesign UI. Setiap item harus menambah tes aturan bisnis/izin yang relevan.

