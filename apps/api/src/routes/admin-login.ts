/**
 * Sign-in of a platform admin: e-mail, password and authenticator code in one request (PO decision 10 Dec 2026). No phone
 * number, no WhatsApp code. Every failure gets the same answer, an unknown e-mail costs as much time as a known one, and the
 * account locks for 15 minutes after five failures in a row (database function, so parallel guesses are counted one by one).
 * The password is checked first; the authenticator code is only spent (and only counted) for the right password.
 */
import { withContext, schema as s, type Database } from '@bakulanku/db';
import type { apiSchema } from '@bakulanku/shared';
import { and, eq, isNull, lt, or, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { spendPasswordTime, verifyPassword } from '../admin-password';
import { recordAudit } from '../audit';
import { deviceOfRequest } from '../device';
import { createSession, sessionCookieHeader } from '../session';
import { matchingStep, type TotpGate } from '../totp';
import type { Handler } from './auth';
import { fail } from './errors';

const REFUSED = 'Surel, kata sandi, atau kode salah. Setelah 5 kali salah berturut-turut, akun terkunci 15 menit.';

export function adminLoginHandlers({ db, totp, now, deviceSecret }: { db: Database; totp: TotpGate; now: () => Date; deviceSecret?: string }): Record<string, Handler> {
  return {
    'POST /v1/admin/auth/login': async (request, reply) => {
      const { email, password, code } = request.body as z.infer<typeof apiSchema.adminLoginBody>;
      const moment = now();
      const found = (await db.execute<{ user_id: string; hash_sandi: string; terkunci_sampai: string | null }>(sql`select user_id, hash_sandi, terkunci_sampai from admin_ambil_kredensial(${email})`)).rows[0];
      if (!found) {
        await spendPasswordTime(password);
        return fail(reply, 401, 'login_gagal', REFUSED);
      }
      const userId = found.user_id;
      const passwordOk = await verifyPassword(password, found.hash_sandi);

      // The code is looked at (and spent) only for the right password on an account that is not locked, and its own per-admin
      // attempt limit still applies. The password was checked first on purpose, so a locked account takes as long to answer.
      const locked = found.terkunci_sampai !== null && new Date(found.terkunci_sampai) > moment;
      let codeOk = false;
      if (passwordOk && !locked && await totp.allow(userId)) {
        codeOk = await withContext(db, { userId }, async (tx) => {
          const [row] = await tx.select().from(s.adminTotp).where(eq(s.adminTotp.userId, userId));
          if (!row) return false;
          const step = matchingStep(totp.open(row.sealedKey), code, moment);
          if (step === null) return false;
          // Moving the last used step forward is what makes a code work only once, also when two arrive together.
          const taken = await tx.update(s.adminTotp).set({ lastStep: step })
            .where(and(eq(s.adminTotp.userId, userId), or(isNull(s.adminTotp.lastStep), lt(s.adminTotp.lastStep, step))))
            .returning({ userId: s.adminTotp.userId });
          return taken.length > 0;
        });
      }

      const success = passwordOk && codeOk;
      // The database decides: while the account is locked a success is refused too, and a failure counts.
      const lockedUntil = (await db.execute<{ kunci: string | null }>(
        sql`select admin_catat_login(${userId}, ${success}, ${moment.toISOString()}::timestamptz) as kunci`)).rows[0]?.kunci ?? null;
      const granted = success && lockedUntil === null;
      await recordAudit(db, {
        userId, role: 'admin_platform', action: 'admin.login', category: 'akun', result: granted ? 'berhasil' : 'ditolak',
        detail: granted ? undefined : { reason: lockedUntil ? 'terkunci' : !passwordOk ? 'sandi' : 'kode' },
      });
      if (!granted) return fail(reply, 401, 'login_gagal', REFUSED);

      await totp.passed(userId);
      // The authenticator code was part of this request: the session starts with the second factor proven.
      const device = deviceOfRequest(request, deviceSecret);
      const { token, user, maxAgeSeconds } = await createSession(db, userId, moment, { totpAt: moment }, device);
      reply.header('set-cookie', sessionCookieHeader(token, maxAgeSeconds));
      if (device.setCookie) reply.header('set-cookie', device.setCookie);
      return { user: { id: user.id, name: user.name, phone: user.phone, isPlatformAdmin: user.isPlatformAdmin } };
    },
  };
}
