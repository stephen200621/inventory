import type { Metadata } from 'next';
import { Inter, Plus_Jakarta_Sans } from 'next/font/google';
import StudioParallaxBg from '@/components/StudioParallaxBg';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-jakarta',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'StockPulse — Warm Editorial Studio Inventory',
  description:
    'Editorial studio inventory operations with 3D spatial parallax, frosted glass panels, and strict single-use QR/barcode serialization.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jakarta.variable}`} suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[#F4F1EC] text-[#1C1917] font-sans relative overflow-x-hidden antialiased"
      >
        <StudioParallaxBg />
        {children}
      </body>
    </html>
  );
}
