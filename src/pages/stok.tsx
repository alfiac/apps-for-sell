import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { PageLayout } from '@/components/app-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Chip, Seg } from '@/components/ui/seg';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { BayarDialog, type TargetBayar } from '@/components/bayar-dialog';
import { DetailProdukDialog, KartuStokDialog, KeluarDialog, OpnameDialog, PindahDialog } from '@/components/stok-dialogs';
import { RevisiPanel } from '@/components/revisi';
import { TombolFoto } from '@/components/foto-nota';
import { formatKemasan, normKey } from '@/legacy/core.js';
import { getCaraNilai, hitungKulak, hitungNilai, setCaraNilai, type CaraNilai } from '@/lib/hitung';
import { useNota } from '@/lib/nota';
import { fotoDari, stokDari, useKulak, type Outbox, type Pembelian } from '@/lib/store';
import { angka, cn, rupiah } from '@/lib/utils';
import { useToko } from '@/lib/toko';

const LABEL: Record<string, string> = { pembelian: 'Pembelian', edit: 'Edit pembelian', opname: 'Penyesuaian stok', foto: 'Foto susulan', pindah: 'Pindah stok', batas: 'Batas minimum', batal: 'Pembatalan', keluar: 'Rusak / hilang', bayar: 'Pembayaran', satuan: 'Satuan / kemasan' };
function infoAntrean(o: Outbox, nama: (k: string) => string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const x = o as Record<string, any>;
  switch (o.type ?? 'pembelian') {
    case 'foto': return 'Foto nota menunggu penyimpanan foto diatur di Vercel';
    case 'opname': return `${x.nama} · ${nama(x.tokoKode)} → ${angka(x.qtyBaru)}`;
    case 'batal': return `Pembelian #${x.pembelianId} · ${x.alasan}`;
    case 'bayar': return `Pembelian #${x.pembelianId} · ${x.bayar === 'lunas' ? 'lunas' : `tempo s/d ${x.jatuhTempo}`}${x.catatan ? ` · ${x.catatan}` : ''}`;
    case 'batas': return `${x.nama} · ${Object.entries((x.min as Record<string, number | null>) ?? { A: x.minA, B: x.minB }).map(([k, v]) => `${k} ${v ?? '-'}`).join(' · ')}`;
    case 'keluar': return `${x.nama} · ${angka(x.qty)} ${x.sebab} di ${nama(x.tokoKode)}`;
    case 'pindah': return `${x.nama} · ${angka(x.qty)} dari ${nama(x.dari)} ke ${nama(x.ke)}`;
    case 'satuan': return `${x.nama} · ${x.kemasan ? `1 ${x.kemasan} = ${angka(x.isi)} ${x.satuan ?? ''}`.trim() : x.satuan || 'tanpa satuan'}`;
    default: {
      const f = x.fotoIds?.length || (x.fotoId ? 1 : 0);
      return `${x.tanggal} · ${x.supplier || '-'} → ${nama(x.tokoSimpan)} · ${x.items?.length ?? 0} item${f ? ` · ${f} foto` : ''}${x.ocr ? ' · data OCR' : ''}`;
    }
  }
}

export default function Stok() {
  const tk = useToko();
  const db = useKulak((s) => s.db);
  useKulak((s) => s.versi);
  const batalkan = useKulak((s) => s.batalkan);
  const bukaEdit = useNota((s) => s.bukaEdit);
  const nav = useNavigate();
  const { hash } = useLocation();
  const [cara, setCara] = useState<CaraNilai>(getCaraNilai);
  const [cari, setCari] = useState('');
  const [arsip, setArsip] = useState(false);
  const [detail, setDetail] = useState<number | null>(null);
  const [pindah, setPindah] = useState<number | null>(null);
  const [keluar, setKeluar] = useState<number | null>(null);
  const [kartu, setKartu] = useState<number | null>(null);
  const [opname, setOpname] = useState<number | null>(null);
  const [batal, setBatal] = useState<Pembelian | null>(null);
  const [revisi, setRevisi] = useState<number | null>(null);
  const [bayar, setBayar] = useState<TargetBayar | null>(null);

  useEffect(() => { if (hash === '#kulak') document.getElementById('kulak')?.scrollIntoView({ behavior: 'smooth' }); }, [hash]);

  // nilai stok & daftar perlu kulak memindai semua pembelian: jangan dihitung ulang tiap ketikan di kotak cari
  const nilai = useMemo(() => hitungNilai(db, cara), [db, cara]);
  const kulak = useMemo(() => hitungKulak(db), [db]);
  const adaBatas = Object.values(db.batas).some((b) => Object.values(b).some((v) => v != null));
  const k = normKey(cari);
  const produk = Object.values(db.produk)
    .filter((p) => {
      const s = stokDari(db, p.id);
      if (p.aktif === false && !arsip && !Object.values(s).some(Boolean)) return false; // arsip disembunyikan bila stok kosong
      return !k || p.key.includes(k);
    })
    .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  const pending = new Set(db.outbox.filter((o) => (o.type ?? 'pembelian') === 'pembelian').map((o) => o.clientId));

  return (
    <PageLayout title="Stok & riwayat" bantuan="data">
      <Card title="Nilai stok" actions={<Seg label="Cara hitung nilai" value={cara} onChange={(c) => { setCara(c); setCaraNilai(c); }} options={[{ value: 'terakhir', label: 'Harga terakhir' }, { value: 'rata', label: 'Rata-rata' }]} />}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <div className="col-span-3 sm:col-span-1"><small className="text-[var(--muted)]">Total</small><p className="text-xl font-semibold tabular-nums">{rupiah(nilai.total)}</p></div>
          {tk.aktif.map((x) => <div key={x.kode}><small className="text-[var(--muted)]">{x.nama}</small><p className="font-semibold tabular-nums">{rupiah(nilai.perToko?.[x.kode] ?? 0)}</p></div>)}
        </div>
        <ul className="mt-3 flex flex-col gap-1 text-sm">
          {nilai.produk.slice(0, 5).map((p) => <li key={p.produkId} className="flex justify-between"><span>{p.nama}</span><b className="tabular-nums">{rupiah(p.nilai)}</b></li>)}
        </ul>
        <p className="mt-2 text-xs text-[var(--muted)]">{nilai.tanpaHarga ? `${nilai.tanpaHarga} produk belum punya harga beli sehingga tidak dihitung. ` : ''}Stok minus tidak dihitung. Penjualan belum dicatat, jadi angka ini adalah nilai barang masuk sampai opname terakhir.</p>
      </Card>

      <Card id="kulak" title={`Perlu kulak${kulak.length ? ` · ${kulak.length} barang` : ''}`}>
        {kulak.length ? (
          <ul className="flex flex-col gap-2 text-sm">
            {kulak.map((x) => (
              <li key={`${x.produkId}-${x.toko}`} className="flex flex-wrap items-center gap-2">
                <button type="button" className="font-medium text-[var(--accent)] underline-offset-2 hover:underline" onClick={() => setDetail(x.produkId)}>{x.nama}</button>
                <Chip>{tk.nama(x.toko)}</Chip>
                <span className="text-xs text-[var(--muted)]">stok {angka(x.stok)} · batas {angka(x.min)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-[var(--muted)]">{adaBatas ? 'Semua stok masih di atas batas minimum.' : 'Belum ada batas minimum. Ketuk nama barang di daftar stok, lalu isi "Batas minimum".'}</p>}
      </Card>

      <Card title="Stok per toko">
        <div className="mb-3 flex items-center gap-3">
          <Input placeholder="Cari produk…" value={cari} onChange={(e) => setCari(e.target.value)} />
          <label className="flex shrink-0 items-center gap-1 text-xs text-[var(--muted)]"><input type="checkbox" checked={arsip} onChange={(e) => setArsip(e.target.checked)} /> Tampilkan arsip</label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-[var(--muted)]"><tr><th className="py-1">Produk</th>{tk.aktif.map((x) => <th key={x.kode} className="text-right">{x.nama}</th>)}<th /></tr></thead>
            <tbody>
              {produk.map((p) => {
                const s = stokDari(db, p.id);
                const b = db.batas[p.id] ?? {};
                const kurang = (t: string) => b[t] != null && (s[t] ?? 0) <= (b[t] as number);
                const sel = (t: string) => <td key={t} className={cn('text-right tabular-nums', (s[t] ?? 0) < 0 && 'text-[var(--danger)]', kurang(t) && 'font-semibold text-amber-600')} title={[b[t] != null ? `Batas minimum ${angka(b[t])}` : '', p.kemasan ? formatKemasan(s[t] ?? 0, p) : ''].filter(Boolean).join(' · ') || undefined}>{angka(s[t] ?? 0)}{p.kemasan && p.isi && (s[t] ?? 0) >= p.isi ? <small className="block text-[10px] text-[var(--muted)]">{angka(Math.floor((s[t] ?? 0) / p.isi))} {p.kemasan}</small> : null}</td>;
                return (
                  <tr key={p.id} className={cn('border-t border-[var(--border)]', p.aktif === false && 'opacity-60')}>
                    <td className="py-2 pr-2"><button type="button" className="text-left font-medium text-[var(--accent)] hover:underline" onClick={() => setDetail(p.id)}>{p.nama}</button>{tk.aktif.some((x) => kurang(x.kode)) ? <> <Chip tone="warn">perlu kulak</Chip></> : null}</td>
                    {tk.aktif.map((x) => sel(x.kode))}
                    <td className="py-2 pl-2"><div className="flex justify-end gap-1"><Button size="sm" variant="outline" onClick={() => setPindah(p.id)}>Pindah</Button><Button size="sm" variant="outline" onClick={() => setOpname(p.id)}>Sesuaikan</Button></div></td>
                  </tr>
                );
              })}
              {!produk.length ? <tr><td colSpan={tk.aktif.length + 2} className="py-4 text-center text-[var(--muted)]">{cari ? 'Tidak ada produk yang cocok' : 'Belum ada produk'}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Menunggu dikirim">
        {db.outbox.length ? (
          <ul className="flex flex-col gap-1 text-sm">
            {db.outbox.map((o, i) => <li key={i}><Chip tone="new">{LABEL[o.type ?? 'pembelian']}</Chip> {infoAntrean(o, tk.nama)}{o.error ? <span className="ml-1 text-[var(--danger)]">{o.error}</span> : null}</li>)}
          </ul>
        ) : <p className="text-sm text-[var(--muted)]">Tidak ada. Semua sudah terkirim.</p>}
      </Card>

      <Card title="Riwayat pembelian">
        <ul className="flex flex-col divide-y divide-[var(--border)]">
          {[...db.pembelian].reverse().map((r) => {
            const foto = fotoDari(r);
            return (
              <li key={r.id} className="flex flex-col gap-2 py-2 text-sm">
                <div className="flex flex-wrap items-center gap-1">
                  <b>{r.tanggal}</b> · {r.supplier || '-'} → {tk.nama(r.tokoSimpan)} · {r.items.length} item · {rupiah(r.total)}
                  {r.clientId && pending.has(r.clientId) ? <Chip tone="new">belum terkirim</Chip> : null}
                  {r.totalNota != null && Math.abs(r.totalNota - r.total) >= 1 ? <Chip tone="bad">selisih nota {rupiah(Math.abs(r.totalNota - r.total))}</Chip> : null}
                  {r.bayar === 'tempo' ? <Chip tone="warn">tempo s/d {r.jatuhTempo ?? '-'}</Chip> : r.lunasPada ? <Chip tone="ok">lunas {r.lunasPada.slice(0, 10)}</Chip> : null}
                </div>
                <div className="flex flex-wrap gap-1">
                  <Button size="sm" variant="outline" onClick={() => { bukaEdit(r); nav('/nota'); }}>Edit</Button>
                  <Button size="sm" variant="outline" onClick={() => setBayar(r)}>Pembayaran</Button>
                  <Button size="sm" variant="outline" className="text-[var(--danger)]" onClick={() => setBatal(r)}>Batalkan</Button>
                  {r.revisi && !r.lokal ? <Button size="sm" variant="outline" onClick={() => setRevisi(revisi === r.id ? null : r.id)}>Lihat revisi ({r.revisi})</Button> : null}
                  {foto.map((u, i) => <TombolFoto key={u} url={u} label={foto.length === 1 ? 'Lihat foto nota' : `Foto ${i + 1}`} />)}
                </div>
                {revisi === r.id ? <RevisiPanel pembelianId={r.id} /> : null}
              </li>
            );
          })}
          {!db.pembelian.length ? <li className="py-2 text-sm text-[var(--muted)]">Belum ada pembelian</li> : null}
        </ul>
      </Card>

      <Card title="Riwayat penyesuaian">
        <ul className="flex flex-col gap-1 text-sm">
          {db.opname.map((o, i) => <li key={i}>{o.waktu ?? ''} · {o.nama} · Toko {o.tokoKode}: {angka(o.sebelum)} → {angka(o.sesudah)} · <span className="text-[var(--muted)]">{o.alasan}</span></li>)}
          {!db.opname.length ? <li className="text-[var(--muted)]">Belum ada penyesuaian</li> : null}
        </ul>
      </Card>

      <DetailProdukDialog produkId={detail} tutup={() => setDetail(null)} onPindah={setPindah} onOpname={setOpname} onKeluar={setKeluar} onKartu={setKartu} />
      <PindahDialog produkId={pindah} tutup={() => setPindah(null)} />
      <KeluarDialog produkId={keluar} tutup={() => setKeluar(null)} />
      <KartuStokDialog produkId={kartu} tutup={() => setKartu(null)} />
      <OpnameDialog produkId={opname} tutup={() => setOpname(null)} />
      <BayarDialog target={bayar} tutup={() => setBayar(null)} />
      <ConfirmDialog
        open={Boolean(batal)}
        onOpenChange={(v) => !v && setBatal(null)}
        title="Batalkan pembelian?"
        description={batal ? `${batal.tanggal} · ${batal.supplier || '-'} · ${tk.nama(batal.tokoSimpan)} · ${batal.items.length} barang · ${rupiah(batal.total)}. Stok dikembalikan; catatan tetap ada di Master data.` : ''}
        confirmLabel="Batalkan pembelian"
        alasan
        onConfirm={async (a) => { await batalkan(batal!, a); toast.success('Pembelian dibatalkan, stok dikembalikan.'); }}
      />
    </PageLayout>
  );
}
