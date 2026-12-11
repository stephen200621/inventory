import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'StockPulse — Inventory & Barcode Management',
  description:
    'Full-stack inventory management, dual-mode barcode scanning, and printable label system.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 font-sans">
        {children}
      </body>
    </html>
  );
}
