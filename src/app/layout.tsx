import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'STOCKPULSE — Serialized Inventory & Barcode Operations',
  description:
    'High-contrast streetwear & sportswear inventory operations with strict single-use QR/barcode serialization.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F6F6F6] text-[#0A0A0A] font-sans">
        {children}
      </body>
    </html>
  );
}
