import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { ConnectionBanner } from '@/components/connection-banner';
import { RegisterServiceWorker } from '@/components/register-sw';
import './globals.css';

// next/font downloads at build time and self-hosts: no visitor data goes to Google.
const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-jakarta', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'BakulanKu', template: '%s · BakulanKu' },
  description: 'Terima pesanan dan catat keuangan lapak pasar Anda.',
};

export const viewport: Viewport = { themeColor: '#b5562e', width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Reading headers() opts routes into dynamic rendering so Next.js injects the per-request CSP nonce.
  await headers();
  return (
    <html lang="id" className={jakarta.variable}>
      <body className="font-sans antialiased">
        <ConnectionBanner />
        {children}
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
