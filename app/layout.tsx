import type {Metadata} from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Aether X1 — 3D Product Showcase',
  description:
    'Interactive 3D wireless flagship headphone showcase with orbital HUD hotspots, animated SVG pointer lines, and studio PBR lighting.',
  openGraph: {
    title: 'Aether X1 — 3D Product Showcase',
    description:
      'Interactive 3D wireless flagship headphone showcase with orbital HUD hotspots, animated SVG pointer lines, and studio PBR lighting.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Aether X1 — 3D Product Showcase',
    description:
      'Interactive 3D wireless flagship headphone showcase with orbital HUD hotspots, animated SVG pointer lines, and studio PBR lighting.',
  },
};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return (
    <html lang="en">
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
