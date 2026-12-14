import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Hello World — Learn · Practice · Connect',
  description:
    'Make friends around the world! Chat with native speakers, practice real conversations, join Voice Rooms, and watch Live Streams.',
  icons: {
    icon: '/images/hero-banner.png',
    apple: '/images/hero-banner.png',
  },
  openGraph: {
    title: 'Hello World — Make Friends Around the World!',
    description: 'Learn · Practice · Connect with language partners worldwide.',
    images: ['/images/hero-banner.png'],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark">
      <body>{children}</body>
    </html>
  );
}
