import { expect, test } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';
import { mockApi, ok } from './mock-api';

test.use({ serviceWorkers: 'block' });

const markets = {
  'GET /v1/markets': () =>
    ok(apiSchema.marketList, {
      items: [{ id: '00000000-0000-4000-8000-000000000001', name: 'Pasar Legi', city: 'Solo' }],
    }),
};

interface CspViolation {
  violatedDirective: string;
  effectiveDirective: string;
  blockedURI: string;
}

test('serves strict CSP and existing security headers without violations on the landing page', async ({ page, request }) => {
  const pageErrors: string[] = [];

  await page.addInitScript(() => {
    const target = window as unknown as { __cspViolations?: CspViolation[] };
    target.__cspViolations = [];
    window.addEventListener('securitypolicyviolation', (event) => {
      target.__cspViolations!.push({
        violatedDirective: event.violatedDirective,
        effectiveDirective: event.effectiveDirective,
        blockedURI: event.blockedURI,
      });
    });
  });
  page.on('pageerror', (error) => {
    pageErrors.push(error.message);
  });

  await mockApi(page, markets);

  const response = await page.goto('/');
  expect(response).not.toBeNull();
  expect(response?.status()).toBe(200);

  const headers = response?.headers() ?? {};
  const csp = headers['content-security-policy'] ?? '';
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("base-uri 'self'");
  expect(csp).toContain("form-action 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toMatch(/script-src [^;]*'nonce-[A-Za-z0-9+/=]+'/);
  expect(csp).not.toContain("'unsafe-inline'");
  expect(csp).not.toContain("'unsafe-eval'");

  // Existing security headers from next.config.ts must remain intact.
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['x-frame-options']).toBe('DENY');
  // Browsers ignore it over plain HTTP, so it is safe to send everywhere.
  expect(headers['strict-transport-security']).toBe('max-age=31536000');
  expect(headers['referrer-policy']).toBe('no-referrer');

  // Hydration + mocked API call complete cleanly without CSP violations.
  await expect(page.getByRole('option', { name: 'Pasar Legi (Solo)' })).toBeAttached();
  const violations = await page.evaluate(
    () => (window as unknown as { __cspViolations?: CspViolation[] }).__cspViolations ?? [],
  );
  expect(violations).toEqual([]);
  expect(pageErrors).toEqual([]);

  // Each request receives a fresh nonce.
  const secondResponse = await request.get('/');
  const secondCsp = secondResponse.headers()['content-security-policy'] ?? '';
  const firstNonce = csp.match(/'nonce-([^']+)'/)?.[1];
  const secondNonce = secondCsp.match(/'nonce-([^']+)'/)?.[1];
  expect(firstNonce).toBeTruthy();
  expect(secondNonce).toBeTruthy();
  expect(secondNonce).not.toBe(firstNonce);

  // PWA manifest and service worker remain accessible.
  const manifestRes = await request.get('/manifest.webmanifest');
  expect(manifestRes.status()).toBe(200);
  const swRes = await request.get('/sw.js');
  expect(swRes.status()).toBe(200);
});

test('applies CSP to store slugs starting with excluded prefixes', async ({ request }) => {
  for (const slugPath of ['/apik-segar', '/icons-toko', '/favicon-ico']) {
    const res = await request.get(slugPath);
    expect(res.status(), slugPath).toBe(200);
    const csp = res.headers()['content-security-policy'] ?? '';
    expect(csp, slugPath).toMatch(/script-src [^;]*'nonce-[A-Za-z0-9+/=]+'/);
  }
});
