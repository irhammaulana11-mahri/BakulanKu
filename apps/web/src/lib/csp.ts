export interface CspOptions {
  nonce: string;
  isDev?: boolean;
  upgradeInsecureRequests?: boolean;
}

export function createNonce(): string {
  return Buffer.from(crypto.randomUUID()).toString('base64');
}

export function buildCspHeader({ nonce, isDev = false, upgradeInsecureRequests = false }: CspOptions): string {
  // React/Next.js dev mode uses eval for server-side error stack reconstruction and injects un-nonced style tags.
  const scriptSrc = ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(isDev ? ["'unsafe-eval'"] : [])];
  const styleSrc = ["'self'", isDev ? "'unsafe-inline'" : `'nonce-${nonce}'`];

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSrc.join(' ')}`,
    `style-src ${styleSrc.join(' ')}`,
    "img-src 'self' blob: data: https://*.google.com https://*.googleapis.com https://*.gstatic.com https://*.tile.openstreetmap.org",
    "font-src 'self'",
    "connect-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(upgradeInsecureRequests ? ['upgrade-insecure-requests'] : []),
  ];

  return directives.join('; ');
}
