import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { PageLayout } from '@/components/app-shell';
import { Card, StatCard } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Seg } from '@/components/ui/seg';
import { rekapPengeluaran, rentangPeriode } from '@/legacy/core.js';
import { api, getMode } from '@/lib/api';
import { useKulak, type Pembelian } from '@/lib/store';
import { angka, csvSel, hariIni, rupiah, unduh } from '@/lib/utils';
import { useToko } from '@/lib/toko';

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const tglPendek = (s: string) => `${Number(s.slice(8, 10))} ${BULAN[Number(s.slice(5, 7)) - 1]}`;
const blnPendek = (s: string) => `${BULAN[Number(s.slice(5, 7)) - 1]} ${s.slice(2, 4)}`;
type Periode = '7-hari' | 'bulan-ini' | 'bulan-lalu' | '3-bulan' | 'tahun-ini' | 'semua';

type Rekap = {
  dari: string | null; sampai: string | null; total: number; jumlahNota: number; rataPerNota: number;
  perHari: { tanggal: string; total: number }[]; perBulan: { bulan: string; total: number }[]; perToko: Record<string, number>;
  perSupplier: { nama: string; nota: number; total: number }[]; produkTerbesar: { nama: string; qty: number; total: number }[];
  perubahanHarga: { nama: string; awal: number; akhir: number; selisih: number; persen: number }[];
};

export default function Laporan() {
  const tk = useToko();
  const [periode, setPeriode] = useState<Periode>('bulan-ini');
  const lokal = useKulak((s) => s.db.pembelian);
  const { dari, sampai } = rentangPeriode(periode, hariIni()) as { dari: string | null; sampai: string | null };
  // data dari server; saat offline memakai data di HP (maksimal 200 nota terbaru)
  const q = useQuery({
    queryKey: ['laporan', getMode(), dari, sampai],
    queryFn: async () => {
      const p = new URLSearchParams();
      if (dari) p.set('dari', dari);
      if (sampai) p.set('sampai', sampai);
      return (await api<{ pembelian: Pembelian[] }>(`laporan/pengeluaran?${p}`)).pembelian;
    },
  });
  const data = q.data ?? (q.isError ? lokal : null);
  const r = data ? (rekapPengeluaran(data, dari, sampai) as Rekap) : null;
  const rentang = r?.dari ? `${tglPendek(r.dari)} – ${tglPendek(r.sampai!)} ${r.sampai!.slice(0, 4)}` : 'Semua waktu';

  function csv() {
    const dalam = (t: string) => (!dari || t >= dari) && (!sampai || t <= sampai);
    const baris = [['tanggal', 'supplier', 'toko', 'barang', 'qty', 'harga', 'subtotal'].join(',')];
    for (const p of data ?? []) {
      const tgl = String(p.tanggal).slice(0, 10);
      if (!dalam(tgl)) continue;
      const toko = p.tokoSimpan ?? (p as unknown as { toko: string }).toko;
      for (const it of p.items ?? []) baris.push([tgl, p.supplier, toko, it.nama, it.qty, it.harga, Number(it.qty) * Number(it.harga)].map(csvSel).join(','));
    }
    unduh(`pengeluaran-${dari ?? 'semua'}${sampai ? `-${sampai}` : ''}.csv`, baris.join('\n'));
  }

  // grafik: per hari bila rentang pendek, per bulan bila panjang
  const perHari = r && r.dari && r.perBulan.length <= 2;
  const seri = !r ? [] : perHari ? r.perHari.map((x) => ({ label: tglPendek(x.tanggal), nilai: x.total })) : r.perBulan.map((x) => ({ label: blnPendek(`${x.bulan}-01`), nilai: x.total }));
  const max = Math.max(1, ...seri.map((x) => x.nilai));
  const totalToko = r ? Object.values(r.perToko).reduce((a, b) => a + b, 0) || 1 : 1;

  return (
    <PageLayout title="Laporan pengeluaran" bantuan="laporan" actions={<Button size="sm" variant="outline" onClick={csv} disabled={!data}><Download className="size-4" /> CSV</Button>}>
      <Seg<Periode> label="Periode" value={periode} onChange={setPeriode} options={[{ value: '7-hari', label: '7 hari' }, { value: 'bulan-ini', label: 'Bulan ini' }, { value: 'bulan-lalu', label: 'Bulan lalu' }, { value: '3-bulan', label: '3 bulan' }, { value: 'tahun-ini', label: 'Tahun ini' }, { value: 'semua', label: 'Semua' }]} />
      <p className="text-xs text-[var(--muted)]">{q.isLoading ? 'Memuat…' : `${rentang}${q.isError ? ' · offline, memakai data di HP ini' : ''}`}</p>
      {r ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <StatCard className="col-span-2 sm:col-span-1" label="Total belanja" value={rupiah(r.total)} />
            <StatCard label="Jumlah nota" value={angka(r.jumlahNota)} />
            <StatCard label="Rata-rata per nota" value={rupiah(r.rataPerNota)} />
          </div>
          <Card title={perHari ? 'Belanja per hari' : 'Belanja per bulan'}>
            {seri.length ? (
              <div className="flex h-40 items-end gap-1 overflow-x-auto">
                {seri.map((x) => (
                  <div key={x.label} className="flex h-full min-w-8 flex-1 flex-col items-center gap-1" title={`${x.label}: ${rupiah(x.nilai)}`}>
                    <span className="text-[10px] text-[var(--muted)]">{x.nilai >= 1e6 ? `${(x.nilai / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt` : `${Math.round(x.nilai / 1000).toLocaleString('id-ID')} rb`}</span>
                    <div className="flex w-full max-w-12 flex-1 items-end"><span className="block w-full rounded-t bg-[var(--accent)]" style={{ height: `${Math.max(3, (x.nilai / max) * 100)}%` }} /></div>
                    <span className="text-[10px] text-[var(--muted)]">{x.label}</span>
                  </div>
                ))}
              </div>
            ) : <p className="text-sm text-[var(--muted)]">Belum ada belanja di periode ini.</p>}
          </Card>
          <Card title="Per toko">
            {tk.semua.filter((t) => t.aktif || r.perToko[t.kode]).map((t0) => { const t = t0.kode; return (
              <div key={t} className="flex items-center gap-3 py-1 text-sm">
                <span className="w-24 truncate">{t0.nama}</span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--border)]"><span className="block h-full bg-[var(--accent)]" style={{ width: `${((r.perToko[t] ?? 0) / totalToko) * 100}%` }} /></span>
                <b className="w-32 text-right tabular-nums">{rupiah(r.perToko[t] ?? 0)}</b>
              </div>
            ); })}
          </Card>
          <Card title="Per supplier">
            <DataTable kolom={[{ key: 'nama', label: 'Supplier' }, { key: 'nota', label: 'Nota', angka: true }, { key: 'total', label: 'Total', angka: true, render: (x) => rupiah(Number(x.total)) }]} rows={r.perSupplier} />
          </Card>
          <Card title="Barang terbesar">
            <DataTable kolom={[{ key: 'nama', label: 'Barang' }, { key: 'qty', label: 'Qty', angka: true, render: (x) => angka(Number(x.qty)) }, { key: 'total', label: 'Total', angka: true, render: (x) => rupiah(Number(x.total)) }]} rows={r.produkTerbesar.slice(0, 10)} />
          </Card>
          <Card title="Perubahan harga">
            <DataTable
              kolom={[
                { key: 'nama', label: 'Barang' }, { key: 'awal', label: 'Awal', angka: true, render: (x) => rupiah(Number(x.awal)) }, { key: 'akhir', label: 'Terakhir', angka: true, render: (x) => rupiah(Number(x.akhir)) },
                { key: 'persen', label: 'Ubah', angka: true, render: (x) => <span className={Number(x.selisih) > 0 ? 'text-[var(--danger)]' : 'text-[var(--ok)]'}>{Number(x.selisih) > 0 ? '▲' : '▼'} {Math.abs(Number(x.persen)).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%</span> },
              ]}
              rows={r.perubahanHarga.slice(0, 15)}
              kosong="Tidak ada perubahan harga di periode ini."
            />
          </Card>
        </>
      ) : null}
    </PageLayout>
  );
}
