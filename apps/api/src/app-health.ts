/** The two health checks. */
import type { FastifyInstance } from 'fastify';
import { loggableError } from '@bakulanku/db';
import { sql } from 'drizzle-orm';
import { type Services } from './routes/auth';

export function registerHealth(app: FastifyInstance, services?: Services) {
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
}
