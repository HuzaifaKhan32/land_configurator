import type { Metadata, Viewport } from 'next';
import { Instrument_Serif, Manrope } from 'next/font/google';
import './globals.css';

const manrope = Manrope({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-manrope',
  display: 'swap',
  fallback: ['system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
});

const instrumentSerif = Instrument_Serif({
  subsets: ['latin'],
  weight: '400',
  style: ['normal', 'italic'],
  variable: '--font-instrument-serif',
  display: 'swap',
  fallback: ['Georgia', 'Times New Roman', 'serif'],
});

export const metadata: Metadata = {
  title: 'Al Jannat Farmhouse Discovery | Gadap, Karachi — Interactive 3D Masterplan',
  description:
    'Explore 48 farmhouse land parcels at Al Jannat Farmhouse Discovery in Gadap, Karachi in interactive 3D with availability filters, 90-degree top-down plot inspection, and site highlights.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#24251D',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${manrope.variable} ${instrumentSerif.variable}`}
      suppressHydrationWarning
    >
      <head>
        <link
          rel="preload"
          href="/images/logos/al-jannat-logo-replaced.webp"
          as="image"
          fetchPriority="high"
        />
        <link
          rel="preload"
          href="/images/logos/Gate.webp"
          as="image"
          fetchPriority="high"
        />
        {/* Temporarily disabled with intro video
        <link
          rel="preload"
          href="/videos/hero-intro-poster.webp"
          as="image"
        />
        */}
        <link
          rel="preload"
          href="/models/plot-greenery.webp"
          as="image"
        />
        <link
          rel="preload"
          href="/models/agriculture-farm.webp"
          as="image"
        />
        <link
          rel="preload"
          href="/models/road.webp"
          as="image"
        />
        <link
          rel="preload"
          href="/models/land_4.glb"
          as="fetch"
          crossOrigin="anonymous"
          fetchPriority="low"
        />
        <link
          rel="preload"
          href="/draco/draco_decoder.wasm"
          as="fetch"
          crossOrigin="anonymous"
          fetchPriority="low"
        />
      </head>
      <body
        suppressHydrationWarning
        className="bg-[#24251D] font-sans text-[#262019] antialiased selection:bg-emerald-700/20"
      >
        {children}
      </body>
    </html>
  );
}
