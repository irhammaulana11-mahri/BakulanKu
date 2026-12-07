/** T28: asks a platform admin for the authenticator code and remembers on the session that it was given. */
import { withContext, schema as s, type Database } from '@bakulanku/db';
import type { apiSchema } from '@bakulanku/shared';
import { and, eq, isNull, lt, or } from 'drizzle-orm';
import type { z } from 'zod';
import { matchingStep, totpIsFresh, type TotpGate } from '../totp';
import type { Handler } from './auth';
import { fail } from './errors';

export function adminTotpHandlers({ db, totp, now }: { db: Database; totp: TotpGate; now: () => Date }): Record<string, Handler> {
  return {
    // The guard has already made sure that both routes are reached by a signed-in platform admin.
    'GET /v1/admin/totp': async (request) => ({ verified: totpIsFresh(request.session!.totpAt, now()) }),

    'POST /v1/admin/totp/verify': async (request, reply) => {
      const { code } = request.body as z.infer<typeof apiSchema.totpVerifyBody>;
      const { user, tokenHash } = request.session!;
      if (!(await totp.allow(user.id))) {
        return fail(reply, 429, 'terlalu_sering', 'Terlalu banyak kode salah. Coba lagi 15 menit lagi.');
      }
      const outcome = await withContext(db, { userId: user.id }, async (tx) => {
        const [row] = await tx.select().from(s.adminTotp).where(eq(s.adminTotp.userId, user.id));
        if (!row) return 'no-key' as const;
        const step = matchingStep(totp.open(row.sealedKey), code, now());
        // Moving the last used step forward is what makes a code work only once, also when two arrive together.
        const taken = step === null ? [] : await tx.update(s.adminTotp).set({ lastStep: step })
          .where(and(eq(s.adminTotp.userId, user.id), or(isNull(s.adminTotp.lastStep), lt(s.adminTotp.lastStep, step))))
          .returning({ userId: s.adminTotp.userId });
        const passed = taken.length > 0;
        if (passed) await tx.update(s.sessions).set({ totpAt: now() }).where(eq(s.sessions.tokenHash, tokenHash));
        await tx.insert(s.auditLogs).values({
          actorUserId: user.id, actorRole: 'admin_platform', action: 'admin.totp', category: 'akun',
          result: passed ? 'berhasil' : 'ditolak', objectType: 'pengguna', objectId: user.id,
        });
        return passed ? 'passed' as const : 'wrong' as const;
      });
      if (outcome === 'no-key') {
        return fail(reply, 409, 'totp_belum_diatur', 'Kode admin belum disiapkan. Jalankan perintahnya di server.');
      }
      if (outcome === 'wrong') {
        return fail(reply, 400, 'kode_salah', 'Kode salah atau sudah dipakai. Tunggu kode berikutnya di aplikasi.');
      }
      await totp.passed(user.id);
      return reply.status(204).send();
    },
  };
}
