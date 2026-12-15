import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Hello World',
    short_name: 'Hello World',
    description: 'Learn · Practice · Connect with people around the world.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#1D4ED8',
    theme_color: '#1D4ED8',
    icons: [
      {
        src: '/logo.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
  };
}
