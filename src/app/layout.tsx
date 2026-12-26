import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Al Jannat Farmhouse Discovery | Interactive 3D Land & Plot Showcase',
  description:
    'Explore 48 farmhouse land parcels at Al Jannat Farmhouse Discovery in interactive 3D with availability filters, 90-degree top-down plot inspection, and site highlights.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#16120c',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link
          rel="preload"
          href="/videos/hero-intro-poster.webp"
          as="image"
        />
        <link
          rel="preload"
          href="/videos/hero-intro.mp4"
          as="video"
          type="video/mp4"
        />
        <link
          rel="preload"
          href="/models/land_4.glb"
          as="fetch"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/draco/draco_decoder.wasm"
          as="fetch"
          crossOrigin="anonymous"
        />
      </head>
      <body
        suppressHydrationWarning
        className="bg-[#ede6d8] font-sans text-[#262019] antialiased selection:bg-emerald-700/20"
      >
        {children}
      </body>
    </html>
  );
}
