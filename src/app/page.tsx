'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { PageLayout } from '@/components/app-shell';
import { Card, StatCard } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { nilaiStok, perluKulak } from '@/legacy/core.js';
import { api } from '@/lib/api';
import { MENU } from '@/lib/menu';
import { useStok } from '@/lib/use-stok';
import { rupiah } from '@/lib/utils';

type Health = { ok?: boolean; db?: string; mode?: string };

export default function Beranda() {
  const health = useQuery({ queryKey: ['health'], queryFn: () => api<Health>('system/health') });
  const stok = useStok();
  const nilai = stok.data ? nilaiStok(stok.data) : null;
  const kulak = stok.data ? (perluKulak(stok.data) as { produkId: number; nama: string; toko: string; stok: number; min: number }[]) : [];

  return (
    <PageLayout title="Kulak Stok" back={null}>
      <div className="grid grid-cols-2 gap-3">
        <StatCard label="Server" value={health.isError ? 'Gagal' : health.data?.ok ? 'Siap' : '…'} hint={health.data?.db ? `Database ${health.data.db}` : undefined} />
        <StatCard label="Nilai stok" value={nilai ? rupiah(nilai.total) : '…'} hint={nilai ? `A ${rupiah(nilai.A)} · B ${rupiah(nilai.B)}` : undefined} />
      </div>
      <Card title={`Perlu kulak${kulak.length ? ` (${kulak.length})` : ''}`}>
        <DataTable
          kolom={[
            { key: 'nama', label: 'Barang' },
            { key: 'toko', label: 'Toko' },
            { key: 'stok', label: 'Stok', angka: true },
            { key: 'min', label: 'Min', angka: true },
          ]}
          rows={kulak}
          kosong={stok.isError ? (stok.error as Error).message : 'Semua stok di atas batas minimum.'}
        />
      </Card>
      <Card title="Menu">
        <nav className="grid grid-cols-3 gap-2">
          {MENU.slice(1).map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className="flex flex-col items-center gap-1 rounded-2xl border border-[var(--border)] p-3 text-center text-xs hover:bg-[var(--border)]">
              <Icon className="size-6" />
              {label}
            </Link>
          ))}
        </nav>
      </Card>
    </PageLayout>
  );
}
