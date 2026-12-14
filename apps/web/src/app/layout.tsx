import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { ConnectionBanner } from '@/components/connection-banner';
import { RegisterServiceWorker } from '@/components/register-sw';
import { ThemeProvider } from '@/components/theme-provider';
import './globals.css';

// next/font downloads at build time and self-hosts: no visitor data goes to Google.
const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-jakarta', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'BakulanKu', template: '%s · BakulanKu' },
  description: 'Terima pesanan dan catat keuangan lapak pasar Anda.',
};

export const viewport: Viewport = { themeColor: '#b5562e', width: 'device-width', initialScale: 1 };

const THEME_INIT_SCRIPT = `(function(){try{var m=localStorage.getItem('bakulanku-theme')||'system';var d=m==='dark'||(m==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d){document.documentElement.classList.add('dark');document.documentElement.style.colorScheme='dark';}else{document.documentElement.classList.remove('dark');document.documentElement.style.colorScheme='light';}}catch(e){}})();`;

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Reading headers() opts routes into dynamic rendering so Next.js injects the per-request CSP nonce.
  const requestHeaders = await headers();
  const nonce = requestHeaders.get('x-nonce') ?? undefined;
  return (
    <html lang="id" className={jakarta.variable} suppressHydrationWarning>
      <body className="font-sans antialiased">
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <ThemeProvider>
          <ConnectionBanner />
          {children}
          <RegisterServiceWorker />
        </ThemeProvider>
      </body>
    </html>
  );
}
