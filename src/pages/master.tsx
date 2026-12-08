import { useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, LogOut } from 'lucide-react';
import { toast } from 'sonner';
import { PageLayout } from '@/components/app-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { DataTable, type Kolom } from '@/components/ui/data-table';
import { FormDialog } from '@/components/form-dialog';
import { MasterToko } from '@/components/master-toko';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Field, Input } from '@/components/ui/input';
import { normKey } from '@/legacy/core.js';
import { adaTokenMaster, api, ApiError, getMode, hapusTokenMaster, isSimulasi, simpanTokenMaster } from '@/lib/api';
import { produkAktif, useKulak } from '@/lib/store';
import { cn, csvSel, unduh } from '@/lib/utils';

type Tabel = { id: string; label: string };
type Baris = Record<string, unknown>;
type Isi = { tabel: string; label: string; total: number; page: number; limit: number; rows: Baris[] };
const KEY_TABEL = 'kulak-master-tabel-list';
const tabelTersimpan = (): Tabel[] => { try { return JSON.parse(sessionStorage.getItem(KEY_TABEL) ?? '[]'); } catch { return []; } };

export default function Master() {
  const [masuk, setMasuk] = useState(adaTokenMaster);
  const [tabelList, setTabelList] = useState<Tabel[]>(tabelTersimpan);
  const [tabel, setTabel] = useState('produk');
  const [cari, setCari] = useState('');
  const [page, setPage] = useState(1);
  const [kosongkan, setKosongkan] = useState(false);
  const [gabung, setGabung] = useState<{ id: number; nama: string } | null>(null);
  const qc = useQueryClient();
  const db = useKulak((s) => s.db);
  const runSync = useKulak((s) => s.runSync);
  const kosongkanLokal = useKulak((s) => s.kosongkanLokal);

  // GET /api/master/<tabel>: satu endpoint per tabel master
  const isi = useQuery({
    queryKey: ['master', getMode(), tabel, cari, page],
    queryFn: async () => {
      try {
        return await api<Isi>(`master/${tabel}?page=${page}&limit=50&cari=${encodeURIComponent(cari)}`, { master: true });
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) { hapusTokenMaster(); setMasuk(false); }
        throw err;
      }
    },
    enabled: masuk,
    placeholderData: keepPreviousData,
    retry: false,
  });
  const segarkan = () => { void qc.invalidateQueries({ queryKey: ['master'] }); void runSync(); };
  const aksi = async (body: Record<string, unknown>) => api('master/aksi', { method: 'POST', master: true, body: JSON.stringify(body) });

  const rows = isi.data?.rows ?? [];
  const sel = (v: unknown) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : String(v ?? ''));
  const kolom: Kolom<Baris>[] = Object.keys(rows[0] ?? {}).map((k) => ({ key: k, label: k, angka: typeof rows[0][k] === 'number', render: (r) => sel(r[k]) }));
  if (tabel === 'produk' && rows.length) {
    kolom.push({
      key: '_aksi', label: '', render: (r) => (
        <div className="flex gap-1">
          <Button size="sm" variant="outline" onClick={() => setGabung({ id: Number(r.id), nama: String(r.nama) })}>Gabung</Button>
          <Button size="sm" variant="outline" onClick={async () => {
            try { await aksi({ aksi: r.aktif ? 'arsip' : 'aktifkan', id: Number(r.id) }); toast.success(r.aktif ? 'Produk diarsip.' : 'Produk diaktifkan.'); segarkan(); } catch (e) { toast.error((e as Error).message); }
          }}>{r.aktif ? 'Arsip' : 'Aktifkan'}</Button>
        </div>
      ),
    });
  }
  const halaman = isi.data ? Math.max(1, Math.ceil(isi.data.total / isi.data.limit)) : 1;

  function csv() {
    const keys = Object.keys(rows[0] ?? {});
    unduh(`master-${tabel}-hal${page}.csv`, [keys.join(','), ...rows.map((r) => keys.map((k) => csvSel(sel(r[k]))).join(','))].join('\n'));
  }

  return (
    <PageLayout
      title="Master data"
      bantuan="master"
      actions={masuk ? <Button size="sm" variant="ghost" aria-label="Keluar master" onClick={() => { hapusTokenMaster(); setMasuk(false); }}><LogOut className="size-4" /></Button> : null}
    >
      <FormDialog
        open={!masuk}
        onOpenChange={() => {}}
        wajib
        title="Masuk master data"
        description="Khusus pemilik. Masukkan password master."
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
          <MasterToko onUbah={() => void qc.invalidateQueries({ queryKey: ['master'] })} />
          <div className="flex flex-wrap gap-2">
            {tabelList.map((t) => (
              <button key={t.id} type="button" onClick={() => { setTabel(t.id); setPage(1); setCari(''); }} className={cn('rounded-full border border-[var(--border)] px-3 py-1 text-xs', tabel === t.id && 'border-[var(--accent)] bg-[var(--accent)] text-white')}>
                {t.label}
              </button>
            ))}
          </div>
          <Card title={`${isi.data?.label ?? tabel}${isi.data ? ` · ${isi.data.total} baris` : ''}`} actions={<Button size="sm" variant="outline" onClick={csv} disabled={!rows.length}><Download className="size-4" /> CSV</Button>}>
            <Input placeholder="Cari…" value={cari} onChange={(e) => { setCari(e.target.value); setPage(1); }} className="mb-3" />
            <DataTable kolom={kolom} rows={rows} kosong={isi.isLoading ? 'Memuat…' : isi.isError ? (isi.error as Error).message : cari ? 'Tidak ada yang cocok.' : 'Tabel ini masih kosong.'} />
            <div className="mt-3 flex items-center justify-between text-xs text-[var(--muted)]">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Sebelumnya</Button>
              Halaman {page} / {halaman}
              <Button size="sm" variant="outline" disabled={page >= halaman} onClick={() => setPage(page + 1)}>Berikutnya</Button>
            </div>
          </Card>
          {isSimulasi() ? (
            <Card title="Kosongkan data simulasi">
              <p className="mb-2 text-sm text-[var(--muted)]">Menghapus semua isi database simulasi untuk mulai latihan dari nol. Data asli tidak tersentuh.</p>
              <Button variant="danger" onClick={() => setKosongkan(true)}>Kosongkan…</Button>
            </Card>
          ) : null}
        </>
      ) : null}

      <FormDialog
        open={Boolean(gabung)}
        onOpenChange={(v) => !v && setGabung(null)}
        title={`Gabung "${gabung?.nama ?? ''}"`}
        description="Stok, riwayat, dan alias produk ini dipindah ke produk tujuan, lalu produk ini diarsip."
        submitLabel="Gabungkan"
        onSubmit={async (fd) => {
          const nama = normKey(String(fd.get('ke') ?? ''));
          const tujuan = Object.values(db.produk).find((p) => p.key === nama);
          if (!tujuan) throw new Error('Produk tujuan tidak ditemukan. Pilih dari daftar saran.');
          if (tujuan.id === gabung!.id) throw new Error('Produk tujuan harus berbeda.');
          await aksi({ aksi: 'gabung', dari: gabung!.id, ke: tujuan.id });
          toast.success(`Digabung ke ${tujuan.nama}.`);
          segarkan();
        }}
      >
        <Field label="Gabung ke produk"><Input name="ke" list="gabung-list" autoFocus required autoComplete="off" /></Field>
        <datalist id="gabung-list">{produkAktif(db).map((p) => <option key={p.id} value={p.nama} />)}</datalist>
      </FormDialog>

      <ConfirmDialog
        open={kosongkan}
        onOpenChange={setKosongkan}
        title="Kosongkan semua data simulasi?"
        description="Semua data di database simulasi dihapus. Data asli tidak tersentuh."
        confirmLabel="Kosongkan"
        ketik="HAPUS SEMUA"
        onConfirm={async () => {
          await aksi({ aksi: 'kosongkan', konfirmasi: 'HAPUS SEMUA' });
          kosongkanLokal();
          toast.success('Database simulasi sudah kosong.');
          void qc.invalidateQueries();
        }}
      />
    </PageLayout>
  );
}
