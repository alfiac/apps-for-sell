import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronLeft } from 'lucide-react';
import { isSimulasi, setMode } from '@/lib/api';
import { SyncStatus } from '@/components/sync-status';
import { TombolBantuan } from '@/components/bantuan';

// Layout halaman yang sama untuk semua halaman: banner simulasi, header (kembali, judul, bantuan, status), konten.
export function PageLayout({ title, back = '/', bantuan, actions, children }: { title: string; back?: string | null; bantuan?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 pb-28 pt-3">
      {isSimulasi() ? (
        <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--warning)] px-3 py-2 text-xs">
          <span><b>Mode simulasi</b>: data latihan, terpisah dari data asli.</span>
          <button type="button" className="underline" onClick={() => confirm('Kembali ke data asli? Catatan simulasi tetap tersimpan di database latihan.') && setMode('utama')}>Keluar</button>
        </div>
      ) : null}
      <header className="flex items-center gap-2">
        {back ? (
          <Link to={back} aria-label="Kembali" className="rounded-full p-1 hover:bg-[var(--border)]"><ChevronLeft className="size-6" /></Link>
        ) : null}
        <h1 className="text-xl font-semibold">{title}</h1>
        {bantuan ? <TombolBantuan id={bantuan} /> : null}
        <div className="ml-auto flex items-center gap-2">
          {actions}
          <SyncStatus />
        </div>
      </header>
      {children}
    </div>
  );
}
