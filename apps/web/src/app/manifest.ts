import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'BakulanKu',
    short_name: 'BakulanKu',
    description: 'Pesanan dan pembukuan lapak pasar',
    start_url: '/',
    display: 'standalone',
    lang: 'id',
    background_color: '#f6f1e7',
    theme_color: '#b5562e',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
