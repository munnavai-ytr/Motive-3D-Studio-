import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'MOTIVE 3D Studio',
    short_name: 'MOTIVE 3D',
    description:
      'Mobile-first hybrid AI and manual 3D creation studio powered by Babylon.js with modeling, sculpting, PBR materials, rigging, animation, and GLB export.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#0F1115',
    theme_color: '#0F1115',
    categories: ['graphics', 'design', 'productivity'],
    icons: [
      {
        src: '/pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
