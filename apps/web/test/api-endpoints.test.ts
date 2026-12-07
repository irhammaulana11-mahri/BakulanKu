import { apiSchema as s } from '@bakulanku/shared';
import { describe, expect, it } from 'vitest';
// Test-only import: the browser bundle never loads server code.
import { contract } from '../../api/src/routes/contract';
import { endpoints } from '@/lib/api/endpoints';

describe('web endpoint list', () => {
  const list = Object.entries(endpoints);

  it('has exactly one entry per route in the API contract, with the same schemas', () => {
    expect(list).toHaveLength(contract.length);
    for (const route of contract) {
      const match = list.filter(([, e]) => e.method === route.method && e.path === route.url);
      expect(match, `${route.method} ${route.url}`).toHaveLength(1);
      const [name, endpoint] = match[0]!;
      const e = endpoint as { params?: unknown; query?: unknown; body?: unknown; response?: unknown; idempotent?: boolean; orderToken?: boolean };
      expect(e.params, `${name}.params`).toBe(route.params);
      expect(e.query, `${name}.query`).toBe(route.query);
      expect(e.body, `${name}.body`).toBe(route.body);
      expect(e.response, `${name}.response`).toBe(route.success.schema);
      expect(Boolean(e.idempotent), `${name}.idempotent`).toBe(route.headers === s.headers.idempotency);
      expect(Boolean(e.orderToken), `${name}.orderToken`).toBe(route.auth === 'orderToken');
    }
  });
});
