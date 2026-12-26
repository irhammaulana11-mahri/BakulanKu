/** The shape of one route in the API contract, and the small helpers its entries share. */
import { OTP_MAX_REQUESTS_PER_HOUR, type Feature, type Permission } from '@bakulanku/shared';
import type { z } from 'zod';

export interface RouteContract {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  tag: string;
  summary: string;
  /** public: anyone. session: logged in. orderToken: session or the secret order link. admin: platform admin. */
  auth: 'public' | 'session' | 'orderToken' | 'admin';
  /** Admin routes also need the authenticator code (TOTP), except the ones that ask for it. */
  beforeTotp?: boolean;
  permission?: Permission;
  /** Plan feature checked with canUse(). */
  feature?: Feature;
  /** Features checked with canUse() only when the request uses the matching fields. */
  fieldFeatures?: Feature[];
  params?: z.ZodType;
  query?: z.ZodType;
  headers?: z.ZodType;
  body?: z.ZodType;
  /** `file`: the answer is a download of this media type, not JSON (so there is no schema to check). */
  success: { status: 200 | 201 | 202 | 204; schema?: z.ZodType; file?: { contentType: string } };
  /** Largest request body in bytes; the app-wide limit when absent. */
  bodyLimit?: number;
  /** Per-IP limit on top of the global one. Per-phone limits are enforced in the handler. */
  rateLimit?: { max: number; timeWindow: string };
}

export const ok = (schema: z.ZodType) => ({ status: 200 as const, schema });
export const created = (schema: z.ZodType) => ({ status: 201 as const, schema });
export const accepted = (schema: z.ZodType) => ({ status: 202 as const, schema });
export const noContent = { status: 204 as const };
export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const xlsxFile = { status: 200 as const, file: { contentType: XLSX_TYPE } };
export const otpLimit = { max: OTP_MAX_REQUESTS_PER_HOUR, timeWindow: '1 hour' };
export const verifyLimit = { max: 10, timeWindow: '15 minutes' };
export const M = '/v1/merchant/stores/:storeId';
