import type { Metadata, Viewport } from 'next';
import './globals.css';

const svgFavicon = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
    <path d="M56 16C31.7 16 12 34.4 12 57c0 10.3 4.1 19.7 10.9 26.9L18.2 103.5l21.3-6.6c5.2 1.4 10.8 2.1 16.5 2.1 24.3 0 44-18.4 44-41S80.3 16 56 16Z" fill="#0EA5E9" stroke="#FFFFFF" stroke-width="7" stroke-linejoin="round"/>
    <path d="M23 30c6-4 16-4 21 0 4 3 1 8-2 12-3 4 2 8 1 13-1 5-6 6-7 11-1 4 3 8 1 11-4 2-10-1-13-6-3-6 0-12-3-18-3-5-6-16 2-23Z" fill="#4ADE80"/>
    <path d="M67 26c6-2 14 1 18 6 4 5 4 12 1 17-3 5-8 6-9 11-1 5 2 10-2 13-4 2-9-2-10-7-1-5 2-11 0-16-2-5-6-7-5-13 1-5 3-9 7-11Z" fill="#4ADE80"/>
    <path d="M99 17L109 8M105 31L117 27M105 45L116 49" stroke="#FACC15" stroke-width="7" stroke-linecap="round"/>
  </svg>`
)}`;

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
    icon: svgFavicon,
    apple: svgFavicon,
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark">
      <body>{children}</body>
    </html>
  );
}
