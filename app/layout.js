import Link from 'next/link';
import './globals.css';

export const metadata = { title: 'Kulak Stok' };

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <body>
        <header>
          <h1>Kulak Stok</h1>
          <nav>
            <Link href="/">Input kulak</Link>
            <Link href="/data">Stok & riwayat</Link>
          </nav>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
