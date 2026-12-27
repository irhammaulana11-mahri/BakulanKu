import type { z } from 'zod';

export interface Endpoint {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Path as written in the contract, e.g. /v1/stores/:slug */
  path: string;
  params?: z.ZodType;
  query?: z.ZodType;
  body?: z.ZodType;
  /** Absent for 204 No Content. */
  response?: z.ZodType;
  /** The route requires an Idempotency-Key header. */
  idempotent?: true;
  /** The route accepts the secret order link token (X-Order-Token). */
  orderToken?: true;
}

export const MERCHANT_BASE = '/v1/merchant/stores/:storeId';
