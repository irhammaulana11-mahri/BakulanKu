/**
 * The headers that protect against clickjacking and content-type sniffing. Found by a pentest of the production server (15 Des
 * 2026): `@fastify/helmet` with no options sets its own content security policy and frame guard, which disagree with the web app's
 * (`X-Frame-Options: SAMEORIGIN` and a permissive CSP, instead of `DENY` and no CSP, since a JSON answer renders no policy anyway).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => { h = await createHarness(); });
afterAll(() => h?.close());

describe('security headers on a JSON answer', () => {
  it('denies framing and carries no content security policy (meaningless on JSON; the HTML pages set their own)', async () => {
    const response = await h.app.inject({ method: 'GET', url: '/v1/markets', headers: { origin: 'https://bakulanku.test' } });
    expect(response.headers['x-frame-options']).toBe('DENY');
    expect(response.headers['content-security-policy']).toBeUndefined();
    expect(response.headers['x-content-type-options']).toBe('nosniff');
  });
});
