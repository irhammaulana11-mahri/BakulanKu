import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { loggableError } from '@bakulanku/db';
import swagger from '@fastify/swagger';
import { sql } from 'drizzle-orm';
import { apiSchema, isSensitive } from '@bakulanku/shared';
import Fastify, { type FastifyError } from 'fastify';
import type { Redis } from 'ioredis';
import type { Writable } from 'node:stream';
import {
  hasZodFastifySchemaValidationErrors, jsonSchemaTransform, serializerCompiler, validatorCompiler,
} from 'fastify-type-provider-zod';
import { z } from 'zod';
import { guardFor } from './guard';
import { adminHandlers } from './routes/admin';
import { adminAuditHandlers } from './routes/admin-audit';
import { adminStoresHandlers } from './routes/admin-stores';
import { staffHandlers } from './routes/staff';
import { purchaseHandlers } from './routes/purchases';
import { bestSellerHandlers } from './routes/best-sellers';
import { cashierShiftHandlers } from './routes/cashier-shifts';
import { lowStockHandlers } from './routes/low-stock';
import { profitHandlers } from './routes/profit';
import { customerHandlers } from './routes/customers';
import { stallHandlers } from './routes/stalls';
import { stockTransferHandlers } from './routes/stock-transfers';
import { stockTakeHandlers } from './routes/stock-takes';
import { adminBillingHandlers } from './routes/admin-billing';
import { adminSubscriptionHandlers } from './routes/admin-subscription';
import { adminBackupHandlers } from './routes/admin-backups';
import { adminSummaryHandlers } from './routes/admin-summary';
import { adminSupportHandlers } from './routes/admin-support';
import { adminLoginHandlers } from './routes/admin-login';
import { adminTotpHandlers } from './routes/admin-totp';
import { platformSettingsHandlers } from './routes/platform-settings';
import { authHandlers, type Handler, type Services } from './routes/auth';
import { cashBookHandlers } from './routes/cash-book';
import { catalogHandlers } from './routes/catalog';
import { expenseHandlers } from './routes/expenses';
import { bankAccountHandlers } from './routes/bank-account';
import { qrisHandlers } from './routes/qris';
import { waGatewayHandlers } from './routes/wa-gateway';
import { waSettingsHandlers } from './routes/wa-settings';
import { billingHandlers } from './routes/billing';
import { planRequestHandlers } from './routes/plan-requests';
import { storeSettingsHandlers } from './routes/store-settings';
import { stockHandlers } from './routes/stock';
import { publicStoreHandlers } from './routes/public-store';
import { productPhotoHandlers } from './routes/product-photos';
import { buyerOrderHandlers } from './routes/buyer-orders';
import { attendanceHandlers } from './routes/attendance';
import { blockedNumberHandlers } from './routes/blocked-numbers';
import { payrollHandlers } from './routes/payroll';
import { workerHandlers } from './routes/workers';
import { merchantOrderHandlers } from './routes/merchant-orders';
import { orderPaymentHandlers } from './routes/order-payments';
import { pickupHandlers } from './routes/pickups';
import { posBillHandlers } from './routes/pos-bills';
import { posSaleHandlers } from './routes/pos-sales';
import { contract, type RouteContract } from './routes/contract';
import { fail } from './routes/errors';
import { registrationHandlers } from './routes/registration';
import { SESSION_COOKIE, findSession, readCookie, sessionCookieHeader, sessionEndReason, type Session } from './session';

declare module 'fastify' {
  interface FastifyRequest {
    /** The signed-in user, when the request carries a valid session cookie. */
    session: Session | null;
    /** When the cookie's session ended because the person signed in on another device. */
    sessionReplaced: boolean;
  }
}

const CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const SECURITY: Record<RouteContract['auth'], Record<string, string[]>[]> = {
  public: [], session: [{ session: [] }], admin: [{ session: [] }], orderToken: [{ session: [] }, { orderToken: [] }],
};
const ERROR_STATUSES = [400, 401, 403, 404, 409, 429, 501, 503];

const describeRules = (route: RouteContract) =>
  [
    route.auth === 'admin' && 'Hanya admin platform.',
    route.permission && `Izin: \`${route.permission}\`.`,
    route.permission && isSensitive(route.permission) && 'Aksi sensitif: tanpa konfirmasi kode WhatsApp yang masih segar dijawab `403 reauth_required` (lihat `/auth/reauth/*`).',
    route.feature && `Fitur paket: \`${route.feature}\`.`,
    route.fieldFeatures && `Fitur paket bila isiannya dipakai: ${route.fieldFeatures.map((f) => `\`${f}\``).join(', ')}.`,
  ].filter(Boolean).join(' ');

export interface AppOptions {
  /** Number of reverse proxies in front of the API, so rate limits see the real client IP. */
  trustedProxyHops?: number;
  logger?: boolean;
  /** Where log lines go; stdout when omitted. */
  logStream?: Writable;
  /** Shared rate-limit counters. Without it they live in this process only (tests, local tools). */
  redis?: Redis;
  rateLimitNamespace?: string;
  /** Requests per minute from one address, across all routes. Tests that call every route of the contract raise it. */
  globalRateLimit?: number;
  /** Database and OTP; without them every route answers 501 (contract-only mode). */
  services?: Services;
  /** Origins of the web app. A changing request from any other origin is refused. */
  allowedOrigins?: string[];
  /** Defaults to the contract; tests may add routes. */
  routes?: RouteContract[];
}

export async function buildApp(options: AppOptions = {}) {
  const {
    trustedProxyHops = 0, logger = false, logStream, redis, rateLimitNamespace = 'batas:', services,
    allowedOrigins = ['http://localhost:3000'], routes = contract,
  } = options;
  const app = Fastify({
    trustProxy: (_address, hop) => hop < trustedProxyHops,
    bodyLimit: 100 * 1024,
    // Phone numbers, OTPs, cookies and order tokens must never be logged.
    // Request bodies are never logged; headers that carry secrets are redacted.
    logger: logger && {
      redact: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["x-order-token"]', 'res.headers["set-cookie"]'],
      ...(logStream && { stream: logStream }),
    },
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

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

  // JSON answers are never rendered as HTML (`X-Content-Type-Options: nosniff` below keeps a browser from trying), so a content
  // security policy is meaningless here; the one the browser acts on is Next.js's own, nonce-based, on the HTML pages (`src/lib/csp.ts`
  // in apps/web). Left at its default, helmet's CSP differs from that one (`frame-ancestors 'self'`, `style-src 'unsafe-inline'`) and
  // its own X-Frame-Options defaults to SAMEORIGIN: both silently loosen with helmet's own version. Pinned here to match the web app.
  await app.register(helmet, { contentSecurityPolicy: false, frameguard: { action: 'deny' } });
  await app.register(rateLimit, {
    max: options.globalRateLimit ?? 300, timeWindow: '1 minute',
    ...(redis && { redis, nameSpace: rateLimitNamespace }),
  });
  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: { title: 'BakulanKu API', version: '0.1.0', description: 'Kontrak MVP. Uang dalam rupiah utuh.' },
      components: {
        securitySchemes: {
          session: { type: 'apiKey', in: 'cookie', name: SESSION_COOKIE },
          orderToken: { type: 'apiKey', in: 'header', name: 'X-Order-Token' },
        },
      },
    },
    transform: jsonSchemaTransform,
  });

  // The cookie is SameSite=Lax; this also stops cross-site fetches. Clients without a browser send
  // no Origin and cannot ride on someone else's cookie, so they pass.
  app.addHook('onRequest', async (request, reply) => {
    if (!CHANGING_METHODS.has(request.method)) return;
    const origin = request.headers.origin;
    const crossSite = origin ? !allowedOrigins.includes(origin) : request.headers['sec-fetch-site'] === 'cross-site';
    if (crossSite) return fail(reply, 403, 'asal_tidak_diizinkan', 'Permintaan ini harus dikirim dari aplikasi BakulanKu.');
  });

  app.decorateRequest('session', null);
  app.decorateRequest('sessionReplaced', false);
  app.decorateRequest('store', null);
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
  const handlers: Record<string, Handler> = services ? {
    ...authHandlers(services),
    ...registrationHandlers({ db: services.db, otp: services.otp, now: services.now ?? (() => new Date()), proofs: services.proofs, deviceSecret: services.deviceSecret }),
    ...adminHandlers({
      db: services.db, now: services.now ?? (() => new Date()), webUrl: services.webUrl ?? 'http://localhost:3000', proofs: services.proofs,
      notify: services.notify ?? (async () => { throw new Error('No notification queue configured'); }),
    }),
    ...adminStoresHandlers({
      db: services.db, now: services.now ?? (() => new Date()),
      notify: services.notify ?? (async () => { throw new Error('No notification queue configured'); }),
    }),
    ...adminAuditHandlers({ db: services.db }),
    ...adminSupportHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...adminSubscriptionHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...adminBillingHandlers({ db: services.db, now: services.now ?? (() => new Date()), totp: services.totp }),
    ...adminBackupHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...adminSummaryHandlers({ db: services.db, now: services.now ?? (() => new Date()), waHealth: services.waHealth, waFailures: services.waFailures }),
    ...(services.totp && adminLoginHandlers({ db: services.db, totp: services.totp, now: services.now ?? (() => new Date()), deviceSecret: services.deviceSecret })),
    ...(services.totp && adminTotpHandlers({ db: services.db, totp: services.totp, now: services.now ?? (() => new Date()) })),
    ...platformSettingsHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...storeSettingsHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...bankAccountHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...qrisHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...waSettingsHandlers({ db: services.db, now: services.now ?? (() => new Date()), seal: services.waSeal, test: services.waTest }),
    ...waGatewayHandlers({ db: services.db, now: services.now ?? (() => new Date()), seal: services.waSeal, test: services.waTest, production: services.production ?? false }),
    ...billingHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...planRequestHandlers({ db: services.db, now: services.now ?? (() => new Date()), proofs: services.proofs, notify: services.notify, webUrl: services.webUrl }),
    ...catalogHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...stockHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...publicStoreHandlers({ db: services.db, now: services.now ?? (() => new Date()), photos: services.photos }),
    ...posSaleHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...posBillHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...productPhotoHandlers({ db: services.db, now: services.now ?? (() => new Date()), photos: services.photos }),
    ...(services.orders && buyerOrderHandlers({
      db: services.db, gate: services.orders, otp: services.otp, now: services.now ?? (() => new Date()), notify: services.notify,
      webUrl: services.webUrl ?? 'http://localhost:3000',
    })),
    ...(services.orders && pickupHandlers({ db: services.db, gate: services.orders, now: services.now ?? (() => new Date()), notify: services.notify })),
    ...expenseHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...cashBookHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...stockTakeHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...stallHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...stockTransferHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...customerHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...profitHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...bestSellerHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...lowStockHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...cashierShiftHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...purchaseHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...staffHandlers({ db: services.db, now: services.now ?? (() => new Date()), notify: services.notify, webUrl: services.webUrl }),
    ...blockedNumberHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...workerHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...attendanceHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...payrollHandlers({ db: services.db, now: services.now ?? (() => new Date()) }),
    ...orderPaymentHandlers({
      db: services.db, now: services.now ?? (() => new Date()), proofs: services.proofs, notify: services.notify, webUrl: services.webUrl, gate: services.orders,
    }),
    ...merchantOrderHandlers({
      db: services.db, now: services.now ?? (() => new Date()), notify: services.notify, webUrl: services.webUrl, gate: services.orders,
    }),
  } : {};

  app.get('/health', { schema: { hide: true } }, async () => ({ status: 'ok' }));
  // For monitoring: can it do its work? No details, because anyone can ask.
  app.get('/health/ready', { schema: { hide: true } }, async (request, reply) => {
    try {
      if (!services) throw new Error('No services configured');
      let timer: NodeJS.Timeout | undefined;
      await Promise.race([
        Promise.all([services.db.execute(sql`select 1`), services.ping?.()]),
        new Promise((_resolve, reject) => { timer = setTimeout(() => reject(new Error('Readiness timed out')), 3000); }),
      ]).finally(() => clearTimeout(timer));
      return { status: 'ok' };
    } catch (error) {
      request.log.error({ err: loggableError(error) });
      return reply.status(503).send({ status: 'gangguan' });
    }
  });

  for (const route of routes) {
    const response: Record<number, unknown> = route.success.file ? {} : {
      [route.success.status]: route.success.schema ?? z.null().describe('Berhasil, tanpa isi'),
    };
    for (const status of ERROR_STATUSES) response[status] = apiSchema.errorSchema;

    app.route({
      method: route.method,
      url: route.url,
      config: route.rateLimit ? { rateLimit: route.rateLimit } : {},
      ...(route.bodyLimit && { bodyLimit: route.bodyLimit }),
      preValidation: guardFor(route, services?.db, services?.now),
      schema: {
        tags: [route.tag],
        summary: route.summary,
        description: describeRules(route),
        security: SECURITY[route.auth],
        ...(route.params && { params: route.params }),
        ...(route.query && { querystring: route.query }),
        ...(route.headers && { headers: route.headers }),
        ...(route.body && { body: route.body }),
        response,
      },
      // Routes without a handler yet answer 501. The guard for every route (T04) comes before more handlers.
      handler: handlers[`${route.method} ${route.url}`]
        ?? ((_request, reply) => fail(reply, 501, 'belum_tersedia', 'Fitur ini belum tersedia.')),
    });
  }

  return app;
}
