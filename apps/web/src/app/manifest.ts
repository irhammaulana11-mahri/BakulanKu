import type { MetadataRoute } from 'next';

/**
 * What Chrome on Android reads to offer "Pasang aplikasi". Only things the app really does: it needs a connection, so nothing
 * here (name, description, shortcut or screenshot label) says it works offline.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    // A stable identity: changing `start_url` later must not make Chrome treat the installed app as a new one.
    id: '/',
    name: 'BakulanKu',
    short_name: 'BakulanKu',
    description: 'Pesanan dan pembukuan lapak pasar',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    orientation: 'portrait',
    lang: 'id',
    dir: 'ltr',
    background_color: '#f6f1e7',
    theme_color: '#b5562e',
    categories: ['business', 'shopping', 'productivity'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      // Full-bleed with the logo in the middle 80%: a launcher may cut it to a circle or a squircle.
      { src: '/icons/icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    // Long-press on the app icon. Merchants sign in first if the session ended.
    shortcuts: [
      { name: 'Pesanan', short_name: 'Pesanan', description: 'Lihat pesanan yang masuk', url: '/pedagang/pesanan' },
      { name: 'Kasir', short_name: 'Kasir', description: 'Catat penjualan langsung', url: '/pedagang/kasir' },
      { name: 'Kas', short_name: 'Kas', description: 'Lihat uang masuk dan uang keluar', url: '/pedagang/kas' },
    ],
    // Made by `pnpm --filter @bakulanku/web exec node scripts/pwa-screenshots.mjs`. They live under /icons/ because the
    // sign-in proxy leaves that path alone.
    screenshots: [
      {
        src: '/icons/screenshots/beranda-hp.png', sizes: '720x1560', type: 'image/png', form_factor: 'narrow',
        label: 'Beranda BakulanKu di HP',
      },
      {
        src: '/icons/screenshots/beranda-lebar.png', sizes: '1280x720', type: 'image/png', form_factor: 'wide',
        label: 'Beranda BakulanKu di layar lebar',
      },
    ],
  };
}
