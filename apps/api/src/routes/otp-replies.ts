/** How the API answers when a WhatsApp code cannot be sent yet or is not accepted. Login and sign-up share it. */
import type { FastifyReply } from 'fastify';
import type { OtpCheck, OtpRateLimitedError } from '../otp';
import { fail } from './errors';

const waitMessage = (seconds: number) => seconds < 120
  ? `Tunggu ${seconds} detik sebelum minta kode lagi.`
  : `Sudah terlalu sering minta kode. Coba lagi sekitar ${Math.ceil(seconds / 60)} menit lagi.`;

export function codeNotSentYet(reply: FastifyReply, error: OtpRateLimitedError) {
  reply.header('retry-after', error.retryAfterSeconds);
  return fail(reply, 429, 'terlalu_sering', waitMessage(error.retryAfterSeconds));
}

export function codeRefused(reply: FastifyReply, check: Exclude<OtpCheck, { ok: true }>) {
  if (check.reason === 'kode_salah') {
    return fail(reply, 400, 'kode_salah', `Kode salah. Masih bisa coba ${check.attemptsLeft} kali lagi.`);
  }
  return fail(reply, 400, 'kode_tidak_berlaku', check.reason === 'terlalu_banyak_percobaan'
    ? 'Terlalu banyak salah. Minta kode baru.'
    : 'Kode sudah tidak berlaku. Minta kode baru.');
}
