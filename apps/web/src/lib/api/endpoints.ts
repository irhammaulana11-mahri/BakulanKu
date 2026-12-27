/**
 * Browser-side list of API routes. It mirrors apps/api/src/routes/contract.ts using the same
 * shared zod schemas, without pulling server code into the bundle. test/api-endpoints.test.ts
 * fails if the two drift apart. The routes are grouped in the endpoints-*.ts files.
 */
import { adminEndpoints } from './endpoints-admin';
import { authEndpoints } from './endpoints-auth';
import { catalogEndpoints } from './endpoints-catalog';
import { moneyEndpoints } from './endpoints-money';
import { orderEndpoints } from './endpoints-orders';
import type { Endpoint } from './endpoint-types';

export type { Endpoint } from './endpoint-types';

export const endpoints = {
  ...authEndpoints,
  ...adminEndpoints,
  ...orderEndpoints,
  ...catalogEndpoints,
  ...moneyEndpoints,
} as const satisfies Record<string, Endpoint>;

export type Endpoints = typeof endpoints;
export type EndpointName = keyof Endpoints;
