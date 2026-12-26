/** The error handler, the same-origin check and the session lookup of every request. */
import type { FastifyInstance } from 'fastify';
import { loggableError } from '@bakulanku/db';
import { type FastifyError } from 'fastify';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';
import { type Services } from './routes/auth';
import { fail } from './routes/errors';
import { SESSION_COOKIE, findSession, readCookie, sessionCookieHeader, sessionEndReason } from './session';

const CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function registerErrorHandler(app: FastifyInstance) {
  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (hasZodFastifySchemaValidationErrors(error)) {
      const message = error.validation[0]?.message ?? 'Data yang dikirim tidak lengkap atau salah';
      return reply.status(400).send({ error: { code: 'input_tidak_valid', message } });
    }
    if (error.statusCode === 429) {
      return reply.status(429).send({ error: { code: 'terlalu_sering', message: 'Terlalu sering mencoba. Tunggu sebentar.' } });
    }
    const status = error.statusCode && error.statusCode < 500 ? error.statusCode : 500;
    if (status === 500) request.log.error({ err: loggableError(error) });
    return reply.status(status).send({
      error: { code: status === 500 ? 'gangguan' : 'permintaan_ditolak', message: 'Maaf, permintaan tidak bisa diproses.' },
    });
  });
}

export function registerOriginGuard(app: FastifyInstance, allowedOrigins: string[]) {
  // The cookie is SameSite=Lax; this also stops cross-site fetches. Clients without a browser send
  // no Origin and cannot ride on someone else's cookie, so they pass.
  app.addHook('onRequest', async (request, reply) => {
    if (!CHANGING_METHODS.has(request.method)) return;
    const origin = request.headers.origin;
    const crossSite = origin ? !allowedOrigins.includes(origin) : request.headers['sec-fetch-site'] === 'cross-site';
    if (crossSite) return fail(reply, 403, 'asal_tidak_diizinkan', 'Permintaan ini harus dikirim dari aplikasi BakulanKu.');
  });
}

export function registerSessionHook(app: FastifyInstance, services?: Services) {
  // onRequest, so the guard (preValidation) already knows who is asking.
  if (services) {
    app.addHook('onRequest', async (request, reply) => {
      const token = readCookie(request.headers.cookie, SESSION_COOKIE);
      if (!token) return;
      request.session = await findSession(services.db, token, (services.now ?? (() => new Date()))());
      // A cookie that no longer opens a session (idle, expired, revoked) is cleared, so the browser stops sending it.
      // A sign-in on this same request adds its own cookie after this one, which wins.
      if (!request.session) {
        reply.header('set-cookie', sessionCookieHeader('', 0));
        request.sessionReplaced = (await sessionEndReason(services.db, token, (services.now ?? (() => new Date()))())) === 'perangkat_baru';
      }
    });
  }
}
