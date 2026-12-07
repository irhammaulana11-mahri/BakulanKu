import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import { apiSchema } from '@bakulanku/shared';
import Fastify, { type FastifyError } from 'fastify';
import type { Redis } from 'ioredis';
import type { Writable } from 'node:stream';
import {
  hasZodFastifySchemaValidationErrors, jsonSchemaTransform, serializerCompiler, validatorCompiler,
} from 'fastify-type-provider-zod';
import { z } from 'zod';
import { contract, type RouteContract } from './routes/contract';

const SECURITY: Record<RouteContract['auth'], Record<string, string[]>[]> = {
  public: [], session: [{ session: [] }], admin: [{ session: [] }], orderToken: [{ session: [] }, { orderToken: [] }],
};
const ERROR_STATUSES = [400, 401, 403, 404, 409, 429, 501];

const describeRules = (route: RouteContract) =>
  [
    route.auth === 'admin' && 'Hanya admin platform.',
    route.permission && `Izin: \`${route.permission}\`.`,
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
}

export async function buildApp(options: AppOptions = {}) {
  const { trustedProxyHops = 0, logger = false, logStream, redis, rateLimitNamespace = 'batas:' } = options;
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
    if (status === 500) request.log.error(error);
    return reply.status(status).send({
      error: { code: status === 500 ? 'gangguan' : 'permintaan_ditolak', message: 'Maaf, permintaan tidak bisa diproses.' },
    });
  });

  await app.register(helmet);
  await app.register(rateLimit, {
    max: 300, timeWindow: '1 minute',
    ...(redis && { redis, nameSpace: rateLimitNamespace }),
  });
  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: { title: 'BakulanKu API', version: '0.1.0', description: 'Kontrak MVP. Uang dalam rupiah utuh.' },
      components: {
        securitySchemes: {
          session: { type: 'apiKey', in: 'cookie', name: 'bk_session' },
          orderToken: { type: 'apiKey', in: 'header', name: 'X-Order-Token' },
        },
      },
    },
    transform: jsonSchemaTransform,
  });

  app.get('/health', { schema: { hide: true } }, async () => ({ status: 'ok' }));

  for (const route of contract) {
    const response: Record<number, unknown> = {
      [route.success.status]: route.success.schema ?? z.null().describe('Berhasil, tanpa isi'),
    };
    for (const status of ERROR_STATUSES) response[status] = apiSchema.errorSchema;

    app.route({
      method: route.method,
      url: route.url,
      config: route.rateLimit ? { rateLimit: route.rateLimit } : {},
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
      // No handler is implemented yet. Auth and permission guards land before any handler (docs/plan.md).
      handler: (_request, reply) =>
        reply.status(501).send({ error: { code: 'belum_tersedia', message: 'Fitur ini belum tersedia.' } }),
    });
  }

  return app;
}
