import type { Metadata, Viewport } from 'next';
import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import { initScript, labelsScript } from '@/lib/preferences';
import { STRINGS } from '@/lib/strings';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL('https://moilolon.com'),
  title: 'moilolon',
  description: 'moilolon.com: the way into the sites of Moisés López López.',
  alternates: { canonical: 'https://moilolon.com/' },
  icons: { icon: { url: '/favicon.svg', type: 'image/svg+xml' } },
  openGraph: {
    type: 'website',
    url: 'https://moilolon.com/',
    title: 'moilolon',
    description: 'The way into the sites of Moisés López López.',
  },
};

export const viewport: Viewport = {
  colorScheme: 'dark light',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // suppressHydrationWarning: lang and data-theme are set by the inline script before React
    // hydrates
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* no-page-custom-font: the root layout is every page. */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Geist:wght@400..800&family=Geist+Mono:wght@400..600&display=swap"
        />
        {/* Theme and language are applied before the first paint, so the page does not flash. */}
        <script dangerouslySetInnerHTML={{ __html: initScript }} />
        {/* Defines <moilolon-nav>, the site switcher every site under the domain loads. */}
        <script src="/nav.js" defer />
      </head>
      <body>
        {children}
        <script dangerouslySetInnerHTML={{ __html: labelsScript(STRINGS) }} />
        {/* Vercel Web Analytics and Speed Insights. Both are enabled per project in Vercel. */}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
