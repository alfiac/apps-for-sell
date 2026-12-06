'use client';

import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { PageLayout } from '@/components/app-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { FormDialog } from '@/components/form-dialog';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Field, Input } from '@/components/ui/input';
import { adaTokenMaster, api, ApiError, getMode, simpanTokenMaster } from '@/lib/api';
import { cn } from '@/lib/utils';

type Tabel = { id: string; label: string };
type Isi = { tabel: string; label: string; total: number; page: number; limit: number; rows: Record<string, unknown>[] };
const KEY_TABEL = 'kulak-master-tabel-list';

export default function Master() {
  const [masuk, setMasuk] = useState(false);
  const [tabelList, setTabelList] = useState<Tabel[]>([]);
  const [tabel, setTabel] = useState('produk');
  const [cari, setCari] = useState('');
  const [page, setPage] = useState(1);
  const [kosongkan, setKosongkan] = useState(false);
  const qc = useQueryClient();

  useEffect(() => {
    if (adaTokenMaster()) {
      setMasuk(true);
      setTabelList(JSON.parse(sessionStorage.getItem(KEY_TABEL) ?? '[]'));
    }
  }, []);

  // GET /api/master/<tabel> — satu endpoint per tabel master
  const isi = useQuery({
    queryKey: ['master', getMode(), tabel, cari, page],
    queryFn: () => api<Isi>(`master/${tabel}?page=${page}&limit=50&cari=${encodeURIComponent(cari)}`, { master: true }),
    enabled: masuk,
    placeholderData: keepPreviousData,
    retry: false,
  });
  useEffect(() => {
    if (isi.error instanceof ApiError && isi.error.status === 401) setMasuk(false);
  }, [isi.error]);

  const rows = isi.data?.rows ?? [];
  const kolom = Object.keys(rows[0] ?? {}).map((k) => ({
    key: k,
    label: k,
    angka: typeof rows[0][k] === 'number',
    render: (r: Record<string, unknown>) => (r[k] !== null && typeof r[k] === 'object' ? JSON.stringify(r[k]) : String(r[k] ?? '')),
  }));
  const halaman = isi.data ? Math.max(1, Math.ceil(isi.data.total / isi.data.limit)) : 1;

  return (
    <PageLayout title="Master data" actions={masuk && getMode() === 'simulasi' ? <Button size="sm" variant="danger" onClick={() => setKosongkan(true)}>Kosongkan</Button> : null}>
      <FormDialog
        open={!masuk}
        onOpenChange={() => {}}
        title="Masuk master data"
        description="Masukkan password master."
        submitLabel="Masuk"
        onSubmit={async (fd) => {
          const r = await api<{ token: string; tabel: Tabel[] }>('master/login', { method: 'POST', body: JSON.stringify({ password: fd.get('password') }) });
          simpanTokenMaster(r.token);
          sessionStorage.setItem(KEY_TABEL, JSON.stringify(r.tabel));
          setTabelList(r.tabel);
          setMasuk(true);
        }}
      >
        <Field label="Password"><Input name="password" type="password" autoFocus required /></Field>
      </FormDialog>

      {masuk ? (
        <>
          <div className="flex flex-wrap gap-2">
            {tabelList.map((t) => (
              <button key={t.id} type="button" onClick={() => { setTabel(t.id); setPage(1); }} className={cn('rounded-full border border-[var(--border)] px-3 py-1 text-xs', tabel === t.id && 'border-[var(--accent)] bg-[var(--accent)] text-white')}>
                {t.label}
              </button>
            ))}
          </div>
          <Card title={`${isi.data?.label ?? tabel}${isi.data ? ` · ${isi.data.total} baris` : ''}`}>
            <Input placeholder="Cari…" value={cari} onChange={(e) => { setCari(e.target.value); setPage(1); }} className="mb-3" />
            <DataTable kolom={kolom} rows={rows} kosong={isi.isLoading ? 'Memuat…' : isi.isError ? (isi.error as Error).message : 'Belum ada data.'} />
            <div className="mt-3 flex items-center justify-between text-xs text-[var(--muted)]">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Sebelumnya</Button>
              Halaman {page} / {halaman}
              <Button size="sm" variant="outline" disabled={page >= halaman} onClick={() => setPage(page + 1)}>Berikutnya</Button>
            </div>
          </Card>
        </>
      ) : null}

      <ConfirmDialog
        open={kosongkan}
        onOpenChange={setKosongkan}
        title="Kosongkan semua data simulasi?"
        description="Semua data di database simulasi dihapus. Data asli tidak tersentuh."
        confirmLabel="Kosongkan"
        ketik="HAPUS SEMUA"
        onConfirm={async () => {
          await api('master/aksi', { method: 'POST', master: true, body: JSON.stringify({ aksi: 'kosongkan', konfirmasi: 'HAPUS SEMUA' }) });
          toast.success('Data simulasi dikosongkan.');
          qc.invalidateQueries();
        }}
      />
    </PageLayout>
  );
}
