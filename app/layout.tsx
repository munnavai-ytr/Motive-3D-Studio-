import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: '#0F1115',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: 'MOTIVE 3D Studio',
  description:
    'Mobile-first hybrid AI and manual 3D creation studio powered by Babylon.js with modeling, sculpting, PBR materials, rigging, animation, IndexedDB persistence, and GLB export.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'MOTIVE 3D',
  },
  icons: {
    icon: '/icon.svg',
    apple: '/apple-touch-icon.png',
  },
  openGraph: {
    title: 'MOTIVE 3D Studio',
    description:
      'Mobile-first hybrid AI and manual 3D creation studio powered by Babylon.js.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'MOTIVE 3D Studio',
    description:
      'Mobile-first hybrid AI and manual 3D creation studio powered by Babylon.js.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${plusJakarta.variable} ${jetbrainsMono.variable}`}>
      <body
        className="bg-[#0F1115] text-[#F0F2F5] font-sans antialiased selection:bg-[#3B82F6]/30 selection:text-white overflow-x-hidden"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
