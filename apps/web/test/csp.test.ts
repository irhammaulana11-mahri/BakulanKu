import { describe, expect, it } from 'vitest';
import { buildCspHeader, createNonce } from '@/lib/csp';

function parseDirectives(header: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const part of header.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const space = trimmed.indexOf(' ');
    if (space === -1) {
      map.set(trimmed, '');
    } else {
      map.set(trimmed.slice(0, space), trimmed.slice(space + 1));
    }
  }
  return map;
}

describe('CSP builder', () => {
  it('builds a strict production policy with nonce and no unsafe script directives', () => {
    const header = buildCspHeader({ nonce: 'test-nonce-123' });
    const directives = parseDirectives(header);

    expect(directives.get('default-src')).toBe("'self'");
    expect(directives.get('object-src')).toBe("'none'");
    expect(directives.get('base-uri')).toBe("'self'");
    expect(directives.get('form-action')).toBe("'self'");
    expect(directives.get('frame-ancestors')).toBe("'none'");
    expect(directives.get('font-src')).toBe("'self'");
    expect(directives.get('connect-src')).toBe("'self'");
    expect(directives.get('manifest-src')).toBe("'self'");
    expect(directives.get('worker-src')).toBe("'self'");
    expect(directives.get('img-src')).toBe("'self' blob: data: https://*.google.com https://*.googleapis.com https://*.gstatic.com https://*.tile.openstreetmap.org");

    const scriptSrc = directives.get('script-src') ?? '';
    expect(scriptSrc).toContain("'self'");
    expect(scriptSrc).toContain("'nonce-test-nonce-123'");
    expect(scriptSrc).toContain("'strict-dynamic'");
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(scriptSrc).not.toContain("'unsafe-eval'");

    const styleSrc = directives.get('style-src') ?? '';
    expect(styleSrc).toContain("'self'");
    expect(styleSrc).toContain("'nonce-test-nonce-123'");
    expect(styleSrc).not.toContain("'unsafe-inline'");

    expect(directives.has('upgrade-insecure-requests')).toBe(false);
  });

  it('adds upgrade-insecure-requests only when requested', () => {
    const header = buildCspHeader({ nonce: 'abc', upgradeInsecureRequests: true });
    const directives = parseDirectives(header);
    expect(directives.has('upgrade-insecure-requests')).toBe(true);
  });

  it('relaxes eval and inline styles only in dev mode while keeping script unsafe-inline off', () => {
    const header = buildCspHeader({ nonce: 'dev-nonce', isDev: true });
    const directives = parseDirectives(header);

    const scriptSrc = directives.get('script-src') ?? '';
    expect(scriptSrc).toContain("'nonce-dev-nonce'");
    expect(scriptSrc).toContain("'unsafe-eval'");
    expect(scriptSrc).not.toContain("'unsafe-inline'");

    const styleSrc = directives.get('style-src') ?? '';
    expect(styleSrc).toContain("'unsafe-inline'");
  });

  it('creates unique base64 nonces without whitespace', () => {
    const first = createNonce();
    const second = createNonce();
    expect(first).toMatch(/^[A-Za-z0-9+/=]+$/);
    expect(second).toMatch(/^[A-Za-z0-9+/=]+$/);
    expect(first).not.toBe(second);
  });
});
