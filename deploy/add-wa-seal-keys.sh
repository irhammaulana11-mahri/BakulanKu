#!/usr/bin/env bash
# ONE TIME, on a server that was set up before W-07d stage 3c: makes the key pair that seals the WhatsApp keys of stores.
# The public half goes to app.env (the API can seal, not open); the private half goes to worker.env only (the worker opens).
# Needs worker.env (add-worker-role.sh first). Run update.sh afterwards so the API and the worker start with the keys.
# Usage: sudo /var/www/bakulanku/src/deploy/add-wa-seal-keys.sh
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh
need_root
[ -e "$ETC_DIR/app.env" ] || die "setup.sh belum pernah dijalankan"
[ -e "$ETC_DIR/worker.env" ] || die "$ETC_DIR/worker.env belum ada: jalankan add-worker-role.sh dulu"
! grep -q '^WA_SEAL_PRIVATE_KEYS=' "$ETC_DIR/worker.env" || die "kunci sudah ada: sudah pernah dijalankan"
! grep -q '^WA_SEAL_PUBLIC_KEY=' "$ETC_DIR/app.env" || die "$ETC_DIR/app.env sudah punya kunci publik: periksa dulu, jangan menimpa"
umask 077
private=$(openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 2>/dev/null)
public=$(printf '%s\n' "$private" | openssl pkey -pubout)
# The worker first: it must be able to open what the API seals before the API starts sealing.
echo "WA_SEAL_PRIVATE_KEYS=1:$(printf '%s\n' "$private" | base64 -w0)" >> "$ETC_DIR/worker.env"
{
  echo "WA_SEAL_KEY_VERSION=1"
  echo "WA_SEAL_PUBLIC_KEY=$(printf '%s\n' "$public" | base64 -w0)"
} >> "$ETC_DIR/app.env"
echo "Selesai. Jalankan update.sh untuk memulai ulang API dan worker dengan kunci barunya."
