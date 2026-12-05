import type { ReactNode } from 'react';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';

// Layout halaman yang sama untuk semua halaman: header, judul, tombol kembali, lebar konten, spasi.
export function PageLayout({
  title,
  back,
  children,
}: {
  title: string;
  back?: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 pb-24 pt-4">
      <header className="flex items-center gap-2">
        {back ? (
          <Link href={back} aria-label="Kembali" className="rounded-full p-1 hover:bg-[var(--border)]">
            <ChevronLeft className="size-6" />
          </Link>
        ) : null}
        <h1 className="text-xl font-semibold">{title}</h1>
      </header>
      {children}
    </div>
  );
}
