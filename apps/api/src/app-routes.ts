/** Puts every route of the contract on the app, with its guard, schema and handler. */
import type { FastifyInstance } from 'fastify';
import { apiSchema, isSensitive } from '@bakulanku/shared';
import { z } from 'zod';
import { guardFor } from './guard';
import { type Handler, type Services } from './routes/auth';
import { type RouteContract } from './routes/contract';
import { fail } from './routes/errors';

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

export function registerContractRoutes(
  app: FastifyInstance, routes: RouteContract[], handlers: Record<string, Handler>, services?: Services,
) {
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
}
