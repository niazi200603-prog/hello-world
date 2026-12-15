import type { Metadata, Viewport } from 'next';
import './globals.css';

// Favicon / app icon: the squircle artwork in public/logo.svg,
// mirrored at app/icon.svg (served by Next.js file convention).

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  themeColor: '#0e111a',
};

export const metadata: Metadata = {
  title: 'Hello World — Meet Foreigners Here',
  description: 'Learn · Practice · Connect with people around the world.',
  icons: {
    icon: [
      { url: '/logo.svg', type: 'image/svg+xml' },
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    shortcut: '/logo.svg',
    apple: '/logo.svg',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark">
      <body>{children}</body>
    </html>
  );
}
