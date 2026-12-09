#!/usr/bin/env node
// Makes the key pair that seals the WhatsApp API keys of stores (W-07d 3c). Prints two .env lines (base64 of the PEM, so systemd reads them without quoting trouble):
//   WA_SEAL_PUBLIC_KEY   goes to the API's env (it can seal, it cannot open)
//   WA_SEAL_PRIVATE_KEYS goes to the worker's env only (it opens), `version:base64` entries separated by commas
// Run it on the machine that holds the secrets, copy each line to its own file, and keep the output out of shell history,
// tickets and chat. To rotate: make a new pair, add its private key to the worker FIRST under the next version number,
// then set the new public key and WA_SEAL_KEY_VERSION on the API; remove an old private key only when no store uses it.
/* global console, process, Buffer */
import { generateKeyPairSync } from 'node:crypto';

const version = Number(process.argv[2] ?? 1);
if (!Number.isInteger(version) || version < 1) {
  console.error('Usage: node scripts/wa-seal-keygen.mjs [version]');
  process.exit(1);
}
const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 3072,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const b64 = (pem) => Buffer.from(pem).toString('base64');
console.log(`# API (app.env of the API)\nWA_SEAL_KEY_VERSION=${version}\nWA_SEAL_PUBLIC_KEY=${b64(publicKey)}\n`);
console.log(`# Worker only (worker.env)\nWA_SEAL_PRIVATE_KEYS=${version}:${b64(privateKey)}`);
