import { tmpdir } from 'node:os';
import path from 'node:path';

/** Where the worker writes the WhatsApp messages of this run. Only made-up numbers ever land here. */
export const OUTBOX = path.join(tmpdir(), 'bakulanku-e2e-full', 'wa.log');
export const ADMIN_PHONE = '+6281100000001';
/** The admin's authenticator key, made up for this suite. */
export const ADMIN_EMAIL = 'admin-uji@contoh.id';
export const ADMIN_PASSWORD = 'kata-sandi-uji-yang-panjang';
export const ADMIN_TOTP_KEY = 'e2e-admin-totp-key-1';
