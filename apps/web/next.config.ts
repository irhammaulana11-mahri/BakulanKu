import path from 'node:path';
import type { NextConfig } from 'next';

const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

const config: NextConfig = {
  // Project rules live in the root CLAUDE.md; stop `next dev` writing its own agent file here.
  agentRules: false,
  transpilePackages: ['@bakulanku/shared'],
  turbopack: { root: path.resolve(import.meta.dirname, '../..') },
  // Same-origin API, so session cookies need no CORS.
  rewrites: async () => [{ source: '/api/:path*', destination: `${apiUrl}/:path*` }],
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        // Order tracking links carry a secret; never leak the URL to other sites.
        { key: 'Referrer-Policy', value: 'no-referrer' },
      ],
    },
  ],
};

export default config;
