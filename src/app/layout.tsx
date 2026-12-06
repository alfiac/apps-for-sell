import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Toaster } from 'sonner';
import { Providers } from '@/components/providers';
import { FabMenu } from '@/components/fab-menu';
import './globals.css';

export const metadata: Metadata = {
  title: 'Kulak Stok',
  description: 'Input belanja / kulak: foto nota, stok Toko A dan B.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <body className="min-h-dvh antialiased">
        <Providers>
          {children}
          <FabMenu />
          <Toaster position="top-center" richColors />
        </Providers>
      </body>
    </html>
  );
}
