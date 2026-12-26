import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import Fastify from 'fastify';
import { jsonSchemaTransform, serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { contract } from './routes/contract';
import { SESSION_COOKIE, type Session } from './session';
import { buildHandlers } from './app-handlers';
import { registerHealth } from './app-health';
import { registerErrorHandler, registerOriginGuard, registerSessionHook } from './app-hooks';
import type { AppOptions } from './app-options';
import { registerContractRoutes } from './app-routes';

declare module 'fastify' {
  interface FastifyRequest {
    /** The signed-in user, when the request carries a valid session cookie. */
    session: Session | null;
    /** When the cookie's session ended because the person signed in on another device. */
    sessionReplaced: boolean;
  }
}

export type { AppOptions } from './app-options';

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

  registerErrorHandler(app);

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
  registerOriginGuard(app, allowedOrigins);

  app.decorateRequest('session', null);
  app.decorateRequest('sessionReplaced', false);
  app.decorateRequest('store', null);
  registerSessionHook(app, services);
  const handlers = services ? buildHandlers(services) : {};

  registerHealth(app, services);

  registerContractRoutes(app, routes, handlers, services);

  return app;
}
