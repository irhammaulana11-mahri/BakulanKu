/**
 * Which device a session was made on (sesi per perangkat, tahap 1). The browser keeps a random id in a long-lived cookie;
 * the database keeps only a keyed hash of it and a short label such as "Chrome di Android". The raw id, the address and the
 * raw User-Agent are never stored, logged or sent anywhere.
 */
import { createHmac, randomBytes } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { readCookie } from './session';

/** `__Host-`: only accepted from this exact host, like the session cookie. */
export const DEVICE_COOKIE = '__Host-bk_device';
const DEVICE_COOKIE_SECONDS = 365 * 24 * 3600;
const DEVICE_ID = /^[A-Za-z0-9_-]{43}$/;
const FALLBACK_SECRET = 'dev-only-device-secret';

export const newDeviceId = () => randomBytes(32).toString('base64url');

/** The part of a keyed hash that goes into the table. Another secret gives another hash, so a copied table says nothing. */
export const deviceHash = (secret: string, deviceId: string) =>
  createHmac('sha256', secret).update(`perangkat-sesi:${deviceId}`).digest('hex');

/** httpOnly so scripts cannot read it; Lax so other sites cannot send it with a form post. */
export function deviceCookieHeader(deviceId: string): string {
  return `${DEVICE_COOKIE}=${deviceId}; Path=/; Max-Age=${DEVICE_COOKIE_SECONDS}; HttpOnly; Secure; SameSite=Lax`;
}

const BROWSERS: [RegExp, string][] = [
  [/Edg(e|A|iOS)?\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/SamsungBrowser\//, 'Samsung Internet'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];
const SYSTEMS: [RegExp, string][] = [
  [/Android/, 'Android'],
  [/iPhone/, 'iPhone'],
  [/iPad/, 'iPad'],
  [/Windows/, 'Windows'],
  [/Macintosh|Mac OS X/, 'Mac'],
  [/CrOS/, 'ChromeOS'],
  [/Linux/, 'Linux'],
];

/**
 * A label made only from the words in the two lists above, so nothing the client sent can end up in it: not a version, not a
 * phone model, not a number. A client that says nothing useful is "Peramban tidak dikenal".
 */
export function deviceLabel(userAgent: string | undefined): string {
  const agent = (userAgent ?? '').slice(0, 512);
  const browser = BROWSERS.find(([pattern]) => pattern.test(agent))?.[1];
  const system = SYSTEMS.find(([pattern]) => pattern.test(agent))?.[1];
  if (!browser) return 'Peramban tidak dikenal';
  return system ? `${browser} di ${system}` : browser;
}

export interface DeviceOfRequest {
  /** The hash to keep with the session. */
  hash: string;
  label: string;
  /** Set when this browser had no (valid) device cookie: the answer must carry a new one. */
  setCookie?: string;
}

/** Reads the device cookie of a sign-in request, or makes a new id when there is none or it is not one of ours. */
export function deviceOfRequest(request: FastifyRequest, secret: string | undefined): DeviceOfRequest {
  if (secret === undefined && process.env.NODE_ENV === 'production') throw new Error('The device secret is missing in production');
  const key = secret ?? FALLBACK_SECRET;
  const sent = readCookie(request.headers.cookie, DEVICE_COOKIE);
  const known = sent !== undefined && DEVICE_ID.test(sent);
  const id = known ? sent : newDeviceId();
  return {
    hash: deviceHash(key, id),
    label: deviceLabel(request.headers['user-agent']),
    ...(known ? {} : { setCookie: deviceCookieHeader(id) }),
  };
}
