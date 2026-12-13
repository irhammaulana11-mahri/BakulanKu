/**
 * One-time codes sent by WhatsApp. Redis holds only keyed hashes, never the phone number or the code,
 * and every check-and-change runs as one Lua script so concurrent requests cannot slip past a limit.
 */
import { createHmac, randomInt } from 'node:crypto';
import {
  OTP_LENGTH, OTP_MAX_ATTEMPTS, OTP_MAX_REQUESTS_PER_HOUR, OTP_RESEND_SECONDS, OTP_TTL_SECONDS, otpMessage,
  findOrdersOtpMessage, reauthOtpMessage, registrationOtpMessage, type NotificationKind,
} from '@bakulanku/shared';
import type { Redis } from 'ioredis';

export type OtpPurpose = 'login' | 'pendaftaran' | 'reauth' | 'cari_pesanan';

const MESSAGES: Record<OtpPurpose, (code: string, minutes: number) => string> = {
  login: otpMessage,
  pendaftaran: registrationOtpMessage,
  reauth: reauthOtpMessage,
  cari_pesanan: findOrdersOtpMessage,
};

export interface OtpLimits {
  ttlSeconds: number;
  resendSeconds: number;
  maxAttempts: number;
  maxPerHour: number;
}

export interface OtpDelivery {
  to: string;
  text: string;
  /** Set for a message that is the store's own to the buyer: the worker sends it through the store's WhatsApp session when it has a working one. */
  storeId?: string;
  /** How long it is worth sending and trying again; see NOTIFICATION_POLICY. Default: `status`. */
  kind?: NotificationKind;
  /** The order the message is about: its outcome is noted on the order (merchant sees a message that did not arrive). */
  orderId?: string;
}

export type OtpCheck =
  | { ok: true }
  | { ok: false; reason: 'kode_salah'; attemptsLeft: number }
  | { ok: false; reason: 'terlalu_banyak_percobaan' | 'kode_tidak_berlaku' };

export class OtpRateLimitedError extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super('Too many OTP requests');
    this.name = 'OtpRateLimitedError';
  }
}

export interface OtpServiceOptions {
  redis: Redis;
  /** HMAC key for the stored hashes. At least 32 characters; from the environment, never the repo. */
  secret: string;
  /** Hands the message to the notification queue. */
  deliver: (message: OtpDelivery) => Promise<void>;
  keyPrefix?: string;
  limits?: Partial<OtpLimits>;
}

// KEYS: code, cooldown, hourly counter. ARGV: hash, ttl, resend, maxPerHour.
// Returns 0 when stored, otherwise the seconds to wait.
const REQUEST = `
local wait = redis.call('TTL', KEYS[2])
if wait > 0 then return wait end
local count = redis.call('INCR', KEYS[3])
if count == 1 then redis.call('EXPIRE', KEYS[3], 3600) end
if count > tonumber(ARGV[4]) then
  redis.call('DECR', KEYS[3])
  return math.max(redis.call('TTL', KEYS[3]), 1)
end
redis.call('DEL', KEYS[1])
redis.call('HSET', KEYS[1], 'h', ARGV[1], 'a', 0)
redis.call('EXPIRE', KEYS[1], ARGV[2])
if tonumber(ARGV[3]) > 0 then redis.call('SET', KEYS[2], 1, 'EX', ARGV[3]) end
return 0`;

// KEYS: code, cooldown. ARGV: hash, maxAttempts. A correct code also lifts the resend wait.
// Returns -1 unknown/expired, -2 used up, -3 accepted, else attempts left.
// Comparing keyed hashes with == leaks nothing useful: an attacker cannot compute them.
const VERIFY = `
local stored = redis.call('HGET', KEYS[1], 'h')
if not stored then return -1 end
if stored == ARGV[1] then redis.call('DEL', KEYS[1], KEYS[2]) return -3 end
local used = redis.call('HINCRBY', KEYS[1], 'a', 1)
local left = tonumber(ARGV[2]) - used
if left <= 0 then redis.call('DEL', KEYS[1]) return -2 end
return left`;

const CODE_PATTERN = new RegExp(`^\\d{${OTP_LENGTH}}$`);

export function createOtpService({ redis, secret, deliver, keyPrefix = 'otp:', limits = {} }: OtpServiceOptions) {
  if (secret.length < 32) throw new Error('OTP secret must be at least 32 characters');
  const config: OtpLimits = {
    ttlSeconds: OTP_TTL_SECONDS, resendSeconds: OTP_RESEND_SECONDS,
    maxAttempts: OTP_MAX_ATTEMPTS, maxPerHour: OTP_MAX_REQUESTS_PER_HOUR, ...limits,
  };
  const hmac = (value: string) => createHmac('sha256', secret).update(value).digest('base64url');
  const keys = (purpose: OtpPurpose, phone: string) => {
    const subject = `${keyPrefix}${purpose}:${hmac(`subject:${phone}`)}`;
    return { code: `${subject}:kode`, cooldown: `${subject}:jeda`, hourly: `${subject}:jam` };
  };
  const codeHash = (purpose: OtpPurpose, phone: string, code: string) => hmac(`code:${purpose}:${phone}:${code}`);

  return {
    /** `phone` must already be normalised (+62…). Throws OtpRateLimitedError when asked too often. */
    /** What a request answers; used when a number is not sent a code, so the answer does not give that away. */
    answerShape: () => ({ resendAfterSeconds: config.resendSeconds, expiresInSeconds: config.ttlSeconds }),

    /** `send: false` runs the same limits and stores the code but sends nothing (a number that must not receive one). */
    async request(purpose: OtpPurpose, phone: string, options: { send?: boolean } = {}) {
      const code = randomInt(0, 10 ** OTP_LENGTH).toString().padStart(OTP_LENGTH, '0');
      const k = keys(purpose, phone);
      const wait = Number(await redis.eval(REQUEST, 3, k.code, k.cooldown, k.hourly,
        codeHash(purpose, phone, code), config.ttlSeconds, config.resendSeconds, config.maxPerHour));
      if (wait > 0) throw new OtpRateLimitedError(wait);
      if (options.send !== false) await deliver({ to: phone, text: MESSAGES[purpose](code, Math.ceil(config.ttlSeconds / 60)), kind: 'kode' });
      return { resendAfterSeconds: config.resendSeconds, expiresInSeconds: config.ttlSeconds };
    },

    async verify(purpose: OtpPurpose, phone: string, code: string): Promise<OtpCheck> {
      // A typo is not a guess: it does not spend an attempt.
      if (!CODE_PATTERN.test(code)) return { ok: false, reason: 'kode_salah', attemptsLeft: config.maxAttempts };
      const k = keys(purpose, phone);
      const result = Number(await redis.eval(VERIFY, 2, k.code, k.cooldown,
        codeHash(purpose, phone, code), config.maxAttempts));
      if (result === -3) return { ok: true };
      if (result === -2) return { ok: false, reason: 'terlalu_banyak_percobaan' };
      if (result === -1) return { ok: false, reason: 'kode_tidak_berlaku' };
      return { ok: false, reason: 'kode_salah', attemptsLeft: result };
    },
  };
}
export type OtpService = ReturnType<typeof createOtpService>;
