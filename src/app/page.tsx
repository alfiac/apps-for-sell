'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { PageLayout } from '@/components/app-shell';
import { Card, StatCard } from '@/components/ui/card';

type Health = { ok?: boolean; versi?: string; database?: string; error?: string };

// Beranda (sementara): status server dan pintasan. Ringkasan stok dan "perlu kulak" menyusul saat modul operasional dipindah.
export default function Beranda() {
  const health = useQuery({
    queryKey: ['health'],
    queryFn: async (): Promise<Health> => {
      const r = await fetch('/api/health');
      return (await r.json()) as Health;
    },
  });

  return (
    <PageLayout title="Kulak Stok">
      <div className="grid grid-cols-2 gap-3">
        <StatCard label="Server" value={health.isError ? 'Gagal' : health.data?.ok ? 'Siap' : '…'} hint={health.data?.versi} />
        <StatCard label="Database" value={health.data?.database ?? '…'} />
      </div>
      <Card title="Menu">
        <nav className="grid grid-cols-2 gap-2 text-sm">
          {[
            ['/catat', 'Catat pembelian'],
            ['/stok', 'Stok & riwayat'],
            ['/pindah', 'Pindah stok'],
            ['/opname', 'Opname'],
            ['/laporan', 'Laporan'],
            ['/master', 'Master data'],
            ['/bantuan', 'Bantuan'],
            ['/pengaturan', 'Pengaturan'],
          ].map(([href, label]) => (
            <Link key={href} href={href} className="rounded-xl border border-[var(--border)] px-3 py-2 hover:bg-[var(--border)]">
              {label}
            </Link>
          ))}
        </nav>
      </Card>
    </PageLayout>
  );
}
