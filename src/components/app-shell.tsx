'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getMode } from '@/lib/api';

// Layout halaman yang sama untuk semua halaman: header, judul, tombol kembali, banner simulasi, lebar dan spasi konten.
export function PageLayout({ title, back = '/', actions, children }: { title: string; back?: string | null; actions?: ReactNode; children: ReactNode }) {
  const [simulasi, setSimulasi] = useState(false);
  useEffect(() => setSimulasi(getMode() === 'simulasi'), []);
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 pb-28 pt-4">
      {simulasi ? (
        <div className="rounded-xl bg-[var(--warning)] px-3 py-2 text-center text-xs">Mode simulasi: data terpisah dari data asli.</div>
      ) : null}
      <header className="flex items-center gap-2">
        {back ? (
          <Link href={back} aria-label="Kembali" className="rounded-full p-1 hover:bg-[var(--border)]">
            <ChevronLeft className="size-6" />
          </Link>
        ) : null}
        <h1 className="flex-1 text-xl font-semibold">{title}</h1>
        {actions}
      </header>
      {children}
    </div>
  );
}
