/** Fake /api for browser tests. Every successful body is checked against the shared contract schema. */
import type { Page, Request } from '@playwright/test';
import { apiSchema } from '@bakulanku/shared';

export interface Reply {
  status?: number;
  body?: unknown;
  raw?: Buffer | string;
  contentType?: string;
  headers?: Record<string, string>;
}
export type Responder = (request: Request, url: URL) => Reply | Promise<Reply>;

export const ok = (schema: { parse: (value: unknown) => unknown }, body: unknown, status = 200): Reply => {
  schema.parse(body);
  return { status, body };
};

export const refused = (status: number, code: string, message: string, headers?: Record<string, string>): Reply => {
  const body = { error: { code, message } };
  apiSchema.errorSchema.parse(body);
  return { status, body, headers };
};

/** Routes are keyed "METHOD /v1/path". Returns the calls made, for assertions. */
export async function mockApi(page: Page, routes: Record<string, Responder>) {
  const calls: { key: string; body: unknown; url: URL }[] = [];
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const key = `${request.method()} ${url.pathname.replace(/^\/api/, '')}`;
    calls.push({ key, body: request.postDataJSON(), url });
    const reply = (await routes[key]?.(request, url)) ?? refused(404, 'tidak_ada', `Tidak ada mock untuk ${key}`);
    await route.fulfill({
      status: reply.status ?? 200,
      headers: reply.headers,
      ...(reply.raw !== undefined
        ? { body: reply.raw, contentType: reply.contentType }
        : reply.body === undefined
          ? {}
          : { json: reply.body }),
    });
  });
  return calls;
}

export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const OTP_SENT = { resendAfterSeconds: 45, expiresInSeconds: 300 };
