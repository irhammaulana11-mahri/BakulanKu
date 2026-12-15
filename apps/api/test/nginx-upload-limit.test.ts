/**
 * Every route that accepts a body larger than nginx's default limit must have its own, larger limit in the nginx site. Otherwise the
 * upload works against the API alone (all the tests) and is refused with 413 on the server (found by the 15 Des 2026 audit, BE-04).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { contract } from '../src/routes/contract';

const conf = readFileSync(path.resolve(import.meta.dirname, '../../../deploy/nginx/bakulanku.conf'), 'utf8');
const MB = 1024 * 1024;
const defaultLimit = Number(/^\s*client_max_body_size (\d+)m;/m.exec(conf)![1]) * MB;
const uploadBlock = /location ~ (\S+) \{\s*client_max_body_size (\d+)m;/.exec(conf);

describe('the nginx site and the upload routes', () => {
  it('has a separate, larger limit for the upload routes', () => {
    expect(uploadBlock).not.toBeNull();
    expect(Number(uploadBlock![2]) * MB).toBeGreaterThan(defaultLimit);
  });

  const big = contract.filter((route) => (route.bodyLimit ?? 0) > defaultLimit);

  it('finds the routes that need it', () => {
    expect(big.length).toBeGreaterThanOrEqual(3);
  });

  it.each(big.map((route) => [`${route.method} ${route.url}`, route] as const))('%s is matched by the upload location and fits its limit', (_name, route) => {
    const publicPath = `/api${route.url.replace(/:[A-Za-z]+/g, 'x').replace('${M}', '')}`;
    expect(new RegExp(uploadBlock![1]!).test(publicPath), publicPath).toBe(true);
    expect(Number(uploadBlock![2]) * MB).toBeGreaterThanOrEqual(route.bodyLimit!);
  });

  it('keeps the small limit for every other route', () => {
    const other = contract.filter((route) => (route.bodyLimit ?? 0) <= defaultLimit);
    for (const route of other) {
      const publicPath = `/api${route.url.replace(/:[A-Za-z]+/g, 'x')}`;
      expect(new RegExp(uploadBlock![1]!).test(publicPath), publicPath).toBe(false);
    }
  });
});
