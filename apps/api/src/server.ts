import { assertRestrictedRole, createDb } from '@bakulanku/db';
import { buildApp } from './app';
import { loadConfig } from './config';

const config = loadConfig();
const { pool } = createDb(config.DATABASE_URL);
await assertRestrictedRole(pool);

const app = await buildApp({ trustedProxyHops: config.TRUSTED_PROXY_HOPS, logger: true });
app.addHook('onClose', () => pool.end());
await app.listen({ port: config.API_PORT, host: config.API_HOST });

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void app.close());
