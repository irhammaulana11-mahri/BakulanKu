#!/usr/bin/env node
// Makes the key pair that seals the WhatsApp API keys of stores (W-07d 3c). Prints two .env lines:
//   WA_SEAL_PUBLIC_KEY   goes to the API's env (it can seal, it cannot open)
//   WA_SEAL_PRIVATE_KEYS goes to the worker's env only (it opens), a JSON object of key version to private key
// Run it on the machine that holds the secrets, copy each line to its own file, and keep the output out of shell history,
// tickets and chat. To rotate: make a new pair, add its private key to the worker FIRST under the next version number,
// then set the new public key and WA_SEAL_KEY_VERSION on the API; remove an old private key only when no store uses it.
import { generateKeyPairSync } from 'node:crypto';
import process from 'node:process';
import { console } from 'node:console';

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
const oneLine = (pem) => pem.trim().replace(/\n/g, '\\n');
console.log(`# API (app.env of the API)\nWA_SEAL_KEY_VERSION=${version}\nWA_SEAL_PUBLIC_KEY=${oneLine(publicKey)}\n`);
console.log(`# Worker only (worker.env)\nWA_SEAL_PRIVATE_KEYS=${JSON.stringify({ [version]: oneLine(privateKey) })}`);
