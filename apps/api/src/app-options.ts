/** The options of `buildApp`. */
import type { Redis } from 'ioredis';
import type { Writable } from 'node:stream';
import { type Services } from './routes/auth';
import { type RouteContract } from './routes/contract';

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
