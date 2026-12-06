'use client';

import { PageLayout } from '@/components/app-shell';
import { Card } from '@/components/ui/card';
import { MENU } from '@/lib/menu';

const judul = MENU.find((m) => m.href === '/laporan')?.label ?? 'laporan';

export default function Halaman() {
  return (
    <PageLayout title={judul}>
      <Card>
        <p className="text-sm text-[var(--muted)]">Halaman ini belum dipindah. Backend-nya sudah siap di modul API; sementara pakai aplikasi versi lama. Lihat MIGRASI.md.</p>
      </Card>
    </PageLayout>
  );
}
