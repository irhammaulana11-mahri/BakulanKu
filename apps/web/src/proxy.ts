import { NextResponse, type NextRequest } from 'next/server';
import { buildCspHeader, createNonce } from './lib/csp';

export function proxy(request: NextRequest) {
  const nonce = createNonce();
  const isDev = process.env.NODE_ENV === 'development';
  // Only upgrade subresources when the client actually arrived over HTTPS so local HTTP `next start` keeps working.
  const isHttps =
    request.nextUrl.protocol === 'https:' ||
    request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() === 'https';

  const csp = buildCspHeader({
    nonce,
    isDev,
    upgradeInsecureRequests: isHttps,
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
  response.headers.set('Content-Security-Policy', csp);

  return response;
}

export const config = {
  matcher: [
    {
      source:
        '/((?!api/|_next/static/|_next/image$|favicon\\.ico$|sw\\.js$|manifest\\.webmanifest$|icons/).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
