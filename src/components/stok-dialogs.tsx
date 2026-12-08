// Dialog stok yang dipakai di beberapa halaman (Stok, Pindah, Opname, Beranda): pindah, sesuaikan, detail produk.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FormDialog } from '@/components/form-dialog';
import { Dialog } from '@/components/ui/dialog';
import { DataTable } from '@/components/ui/data-table';
import { Field, Input } from '@/components/ui/input';
import { Seg } from '@/components/ui/seg';
import { Button } from '@/components/ui/button';
import { detailProduk, formatKemasan, kartuStok, parseAngka } from '@/legacy/core.js';
import { api, getMode } from '@/lib/api';
import { stokDari, useKulak, type Sebab, type Toko } from '@/lib/store';
import { angka, cn, rupiah } from '@/lib/utils';
import { useToko } from '@/lib/toko';

// Ringkasan stok: "Toko A 3 · Toko B 0 · ..." untuk toko aktif.
const ringkas = (t: ReturnType<typeof useToko>, s: Record<string, number>) => t.aktif.map((x) => `${x.nama} ${angka(s[x.kode] ?? 0)}`).join(' · ');
// Toko dengan stok terbanyak = pilihan awal untuk asal pindah / barang keluar.
const terbanyak = (t: ReturnType<typeof useToko>, s: Record<string, number>) => t.aktif.reduce((a, x) => ((s[x.kode] ?? 0) > (s[a] ?? 0) ? x.kode : a), t.aktif[0]?.kode ?? 'A');

type Buka = { produkId: number | null; tutup: () => void };

export function PindahDialog({ produkId, tutup }: Buka) {
  const db = useKulak((s) => s.db);
  const pindah = useKulak((s) => s.pindah);
  const t = useToko();
  const s = produkId != null ? stokDari(db, produkId) : {};
  const [dari, setDari] = useState<Toko | null>(null);
  const [tujuan, setTujuan] = useState<Toko | null>(null);
  const asal: Toko = dari ?? terbanyak(t, s);
  const ke: Toko = tujuan && tujuan !== asal && t.aktif.some((x) => x.kode === tujuan) ? tujuan : (t.aktif.find((x) => x.kode !== asal)?.kode ?? asal);
  const p = produkId != null ? db.produk[produkId] : null;
  return (
    <FormDialog
      open={produkId != null}
      onOpenChange={(v) => { if (!v) { setDari(null); setTujuan(null); tutup(); } }}
      title={`Pindah stok: ${p?.nama ?? ''}`}
      description={`Stok sekarang: ${ringkas(t, s)}`}
      submitLabel="Pindahkan"
      onSubmit={(fd) => {
        const qty = parseAngka(String(fd.get('qty') ?? ''), { desimal: true });
        if (!Number.isFinite(qty) || qty <= 0) throw new Error('Isi jumlah yang dipindah (lebih dari 0).');
        if (asal === ke) throw new Error('Perlu minimal dua toko aktif untuk memindah stok.');
        if (qty > (s[asal] ?? 0) && !confirm(`Stok tercatat di ${t.nama(asal)} hanya ${angka(s[asal] ?? 0)}. Tetap pindahkan ${angka(qty)}? Stok ${t.nama(asal)} akan minus.`)) throw new Error('Dibatalkan.');
        pindah(produkId!, asal, ke, qty, String(fd.get('alasan') ?? ''));
        toast.success(`${angka(qty)} ${p?.nama} dipindah dari ${t.nama(asal)} ke ${t.nama(ke)}.`);
        setDari(null);
        setTujuan(null);
      }}
    >
      <Field label="Dari"><Seg label="Toko asal" value={asal} onChange={setDari} options={t.opsi} /></Field>
      <Field label="Ke"><Seg label="Toko tujuan" value={ke} onChange={setTujuan} options={t.opsi.filter((o) => o.value !== asal)} /></Field>
      <Field label="Jumlah"><Input name="qty" inputMode="decimal" autoFocus required /></Field>
      <Field label="Catatan (boleh kosong)"><Input name="alasan" /></Field>
    </FormDialog>
  );
}

export function KeluarDialog({ produkId, tutup }: Buka) {
  const db = useKulak((s) => s.db);
  const keluar = useKulak((s) => s.keluar);
  const [toko, setToko] = useState<Toko | null>(null);
  const [sebab, setSebab] = useState<Sebab>('rusak');
  const t = useToko();
  const s = produkId != null ? stokDari(db, produkId) : {};
  const asal: Toko = toko && t.aktif.some((x) => x.kode === toko) ? toko : terbanyak(t, s);
  const p = produkId != null ? db.produk[produkId] : null;
  const reset = () => { setToko(null); setSebab('rusak'); };
  return (
    <FormDialog
      open={produkId != null}
      onOpenChange={(v) => { if (!v) { reset(); tutup(); } }}
      title={`Barang rusak / hilang: ${p?.nama ?? ''}`}
      description={`Stok sekarang: ${ringkas(t, s)}. Stok berkurang sebesar jumlah ini.`}
      submitLabel="Kurangi stok"
      onSubmit={(fd) => {
        const qty = parseAngka(String(fd.get('qty') ?? ''), { desimal: true });
        if (!Number.isFinite(qty) || qty <= 0) throw new Error('Isi jumlah yang berkurang (lebih dari 0).');
        if (qty > (s[asal] ?? 0) && !confirm(`Stok tercatat di ${t.nama(asal)} hanya ${angka(s[asal] ?? 0)}. Tetap kurangi ${angka(qty)}? Stok akan minus.`)) throw new Error('Dibatalkan.');
        keluar(produkId!, asal, qty, sebab, String(fd.get('alasan') ?? ''));
        toast.success(`${angka(qty)} ${p?.nama} dikurangi dari ${t.nama(asal)} (${sebab}).`);
        reset();
      }}
    >
      <Field label="Toko"><Seg label="Toko" value={asal} onChange={setToko} options={t.opsi} /></Field>
      <Field label="Sebab"><Seg<Sebab> label="Sebab" value={sebab} onChange={setSebab} options={[{ value: 'rusak', label: 'Rusak' }, { value: 'hilang', label: 'Hilang' }, { value: 'lainnya', label: 'Lainnya' }]} /></Field>
      <Field label="Jumlah"><Input name="qty" inputMode="decimal" autoFocus required /></Field>
      <Field label="Catatan (boleh kosong)"><Input name="alasan" placeholder="mis. kemasan bocor, kadaluarsa" /></Field>
    </FormDialog>
  );
}

type MutasiKartu = { id: number; waktu: string; toko: string; delta: number; jenis: string; ket: string };

// Kartu stok: semua mutasi satu produk dengan saldo berjalan. Data dari server, jadi perlu online.
export function KartuStokDialog({ produkId, tutup }: Buka) {
  const db = useKulak((s) => s.db);
  const p = produkId != null ? db.produk[produkId] : null;
  const q = useQuery({
    queryKey: ['kartu-stok', getMode(), p?.nama],
    enabled: produkId != null && Boolean(p),
    queryFn: async () => (await api<{ mutasi: MutasiKartu[]; terpotong: boolean }>(`operasional/kartu-stok?nama=${encodeURIComponent(p!.nama)}`)),
  });
  const t = useToko();
  const baris = q.data ? (kartuStok(q.data.mutasi) as (MutasiKartu & { saldoToko: Record<string, number>; saldo: number })[]) : [];
  return (
    <Dialog open={produkId != null} onOpenChange={(v) => !v && tutup()} title={`Kartu stok: ${p?.nama ?? ''}`} description="Setiap perubahan stok, urut waktu, dengan saldo sesudahnya." sheet>
      {q.isPending ? <p className="text-sm text-[var(--muted)]">Memuat…</p> : null}
      {q.isError ? <p role="alert" className="text-sm text-[var(--danger)]">{(q.error as Error).message === 'Failed to fetch' ? 'Kartu stok perlu internet.' : (q.error as Error).message} Produk yang baru dibuat di HP muncul setelah tersinkron.</p> : null}
      {q.data && !baris.length ? <p className="text-sm text-[var(--muted)]">Belum ada mutasi.</p> : null}
      {baris.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-[var(--muted)]"><th className="py-1 pr-2">Waktu</th><th className="pr-2">Keterangan</th><th className="pr-2">Toko</th><th className="pr-2 text-right">Ubah</th>{t.semua.map((x) => <th key={x.kode} className="pr-2 text-right">{x.nama}</th>)}</tr></thead>
            <tbody>
              {[...baris].reverse().map((m) => (
                <tr key={m.id} className="border-t border-[var(--border)] align-top">
                  <td className="py-1 pr-2 whitespace-nowrap text-xs text-[var(--muted)]">{m.waktu}</td>
                  <td className="pr-2">{m.ket}</td>
                  <td className="pr-2">{t.nama(m.toko)}</td>
                  <td className={cn('pr-2 text-right tabular-nums', m.delta < 0 ? 'text-[var(--danger)]' : 'text-[var(--ok)]')}>{m.delta > 0 ? '+' : ''}{angka(m.delta)}</td>
                  {t.semua.map((x) => <td key={x.kode} className="pr-2 text-right tabular-nums">{angka(m.saldoToko[x.kode] ?? 0)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          {q.data?.terpotong ? <p className="mt-2 text-xs text-[var(--muted)]">Menampilkan 2.000 mutasi pertama. Riwayat lengkap ada di Master data → Mutasi stok.</p> : null}
        </div>
      ) : null}
    </Dialog>
  );
}

export function OpnameDialog({ produkId, tutup }: Buka) {
  const db = useKulak((s) => s.db);
  const opname = useKulak((s) => s.opname);
  const t = useToko();
  const [tokoPilih, setToko] = useState<Toko | null>(null);
  const toko: Toko = tokoPilih && t.aktif.some((x) => x.kode === tokoPilih) ? tokoPilih : (t.aktif[0]?.kode ?? 'A');
  const p = produkId != null ? db.produk[produkId] : null;
  const s = produkId != null ? stokDari(db, produkId) : {};
  return (
    <FormDialog
      open={produkId != null}
      onOpenChange={(v) => { if (!v) { setToko(null); tutup(); } }}
      title={`Sesuaikan stok: ${p?.nama ?? ''}`}
      description="Isi jumlah yang benar-benar ada di rak, lalu tulis alasannya."
      submitLabel="Simpan penyesuaian"
      onSubmit={(fd) => {
        const qtyBaru = parseAngka(String(fd.get('qty') ?? ''), { desimal: true });
        const alasan = String(fd.get('alasan') ?? '').trim();
        if (!Number.isFinite(qtyBaru) || qtyBaru < 0) throw new Error('Isi stok sebenarnya dengan angka 0 atau lebih.');
        if (!alasan) throw new Error('Isi alasan penyesuaian.');
        opname(produkId!, toko, qtyBaru, alasan);
        toast.success(`Stok ${p?.nama} di ${t.nama(toko)} disesuaikan ke ${angka(qtyBaru)}.`);
        setToko(null);
      }}
    >
      <Field label="Toko"><Seg label="Toko" value={toko} onChange={setToko} options={t.opsi} /></Field>
      <p className="text-sm text-[var(--muted)]">Stok tercatat: <b>{angka(s[toko] ?? 0)}</b></p>
      <Field label="Stok sebenarnya"><Input name="qty" inputMode="decimal" autoFocus required /></Field>
      <Field label="Alasan"><Input name="alasan" required placeholder="mis. rusak, hilang, salah hitung" /></Field>
    </FormDialog>
  );
}

// Satuan dasar stok + satu kemasan besar (1 dus = 40 bks). Input sendiri (bukan bagian form batas),
// supaya menyimpan satuan tidak ikut mengirim batas minimum.
function SatuanProduk({ produkId }: { produkId: number }) {
  const p = useKulak((s) => s.db.produk[produkId]);
  const setSatuan = useKulak((s) => s.setSatuan);
  const [satuan, setSat] = useState(p?.satuan ?? '');
  const [kemasan, setKem] = useState(p?.kemasan ?? '');
  const [isi, setIsi] = useState(p?.isi != null ? String(p.isi) : '');
  const [pesan, setPesan] = useState<{ ok: boolean; teks: string } | null>(null);
  if (!p) return null;
  function simpan() {
    setPesan(null);
    const n = isi.trim() === '' ? null : parseAngka(isi, { desimal: true });
    if (n !== null && !Number.isFinite(n)) { setPesan({ ok: false, teks: 'Isi per kemasan harus angka.' }); return; }
    try {
      setSatuan(produkId, { satuan, kemasan: kemasan.trim() || null, isi: kemasan.trim() ? n : null });
      setPesan({ ok: true, teks: 'Satuan tersimpan.' });
    } catch (err) {
      setPesan({ ok: false, teks: (err as Error).message });
    }
  }
  return (
    <details className="rounded-xl border border-[var(--border)] p-2" open={Boolean(p.satuan || p.kemasan)}>
      <summary className="cursor-pointer font-medium">Satuan dan kemasan{p.kemasan && p.isi ? `: 1 ${p.kemasan} = ${angka(p.isi)} ${p.satuan ?? ''}` : p.satuan ? `: ${p.satuan}` : ''}</summary>
      <p className="mt-1 text-xs text-[var(--muted)]">Stok selalu dihitung dalam satuan dasar. Bila barang dibeli per kemasan, tabel nota menawarkan konversi (qty × isi, harga ÷ isi).</p>
      <div className="mt-2 grid grid-cols-3 gap-2">
        <Field label="Satuan dasar"><Input value={satuan} onChange={(e) => setSat(e.target.value)} placeholder="bks" aria-label="Satuan dasar" /></Field>
        <Field label="Kemasan"><Input value={kemasan} onChange={(e) => setKem(e.target.value)} placeholder="dus" aria-label="Nama kemasan" /></Field>
        <Field label="Isi"><Input value={isi} onChange={(e) => setIsi(e.target.value)} inputMode="decimal" placeholder="40" aria-label="Isi per kemasan" /></Field>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <Button type="button" size="sm" variant="outline" onClick={simpan}>Simpan satuan</Button>
        {pesan ? <span role={pesan.ok ? 'status' : 'alert'} className={cn('text-xs', pesan.ok ? 'text-[var(--ok)]' : 'text-[var(--danger)]')}>{pesan.teks}</span> : null}
      </div>
    </details>
  );
}

export function DetailProdukDialog({ produkId, tutup, onPindah, onOpname, onKeluar, onKartu }: Buka & { onPindah: (id: number) => void; onOpname: (id: number) => void; onKeluar: (id: number) => void; onKartu: (id: number) => void }) {
  const db = useKulak((s) => s.db);
  const setBatas = useKulak((s) => s.setBatas);
  const t = useToko();
  const p = produkId != null ? db.produk[produkId] : null;
  const s = produkId != null ? stokDari(db, produkId) : {};
  const d = p ? detailProduk(db.pembelian, p) : null;
  const b = produkId != null ? db.batas[produkId] : null;
  const baca = (v: FormDataEntryValue | null) => { const t = String(v ?? '').trim(); return t === '' ? null : parseAngka(t, { desimal: true }); };
  return (
    <FormDialog
      open={produkId != null}
      onOpenChange={(v) => !v && tutup()}
      title={p?.nama ?? ''}
      submitLabel="Simpan batas"
      tutupSetelahSimpan={false}
      onSubmit={(fd) => {
        const min: Record<string, number | null> = {};
        for (const x of t.aktif) min[x.kode] = baca(fd.get('min_' + x.kode));
        if (Object.values(min).some((m) => m !== null && (!Number.isFinite(m) || m < 0))) throw new Error('Isi angka 0 atau lebih, atau kosongkan.');
        setBatas(produkId!, min);
        toast.success('Batas minimum tersimpan.');
      }}
    >
      <div className="grid grid-cols-2 gap-2 text-sm">
        {[...t.aktif.map((x) => [x.nama, p ? formatKemasan(s[x.kode] ?? 0, p) : angka(s[x.kode] ?? 0)]), ['Harga terakhir', d?.hargaTerakhir == null ? '—' : rupiah(d.hargaTerakhir)], ['Harga rata-rata', d?.hargaRata == null ? '—' : rupiah(d.hargaRata)]].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-[var(--background)] p-2"><small className="text-[var(--muted)]">{k}</small><p className="font-semibold tabular-nums">{v}</p></div>
        ))}
      </div>
      {d?.jumlahBeli ? <p className="text-xs text-[var(--muted)]">Dibeli {d.jumlahBeli}× · total {angka(d.qtyTotal)} · harga {rupiah(d.hargaMin)} – {rupiah(d.hargaMax)}</p> : null}
      {produkId != null ? <SatuanProduk key={produkId} produkId={produkId} /> : null}
      <h3 className="font-medium">Batas minimum</h3>
      <p className="text-xs text-[var(--muted)]">Bila stok sama dengan atau di bawah angka ini, barang masuk daftar <b>Perlu kulak</b>. Kosongkan untuk tanpa batas.</p>
      <div className="grid grid-cols-2 gap-3" key={produkId ?? 'x'}>
        {t.aktif.map((x) => <Field key={x.kode} label={x.nama}><Input name={'min_' + x.kode} inputMode="decimal" defaultValue={b?.[x.kode] ?? ''} placeholder="tanpa batas" /></Field>)}
      </div>
      <h3 className="font-medium">Riwayat beli</h3>
      <DataTable
        kolom={[
          { key: 'tanggal', label: 'Tanggal' }, { key: 'supplier', label: 'Supplier' }, { key: 'toko', label: 'Toko' },
          { key: 'qty', label: 'Qty', angka: true, render: (r) => angka(Number(r.qty)) },
          { key: 'harga', label: 'Harga', angka: true, render: (r) => rupiah(Number(r.harga)) },
        ]}
        rows={(d?.riwayat ?? []) as Record<string, unknown>[]}
        kosong="Belum ada pembelian untuk produk ini di HP ini."
      />
      <p className="text-xs text-[var(--muted)]">Dari 200 pembelian terbaru yang ada di HP. Riwayat lengkap ada di Master data → Item pembelian.</p>
      <div className="flex gap-2">
        <Button type="button" size="sm" variant="outline" onClick={() => { const id = produkId!; tutup(); onPindah(id); }}>Pindah stok</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => { const id = produkId!; tutup(); onOpname(id); }}>Sesuaikan stok</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => { const id = produkId!; tutup(); onKeluar(id); }}>Rusak / hilang</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => { const id = produkId!; tutup(); onKartu(id); }}>Kartu stok</Button>
      </div>
    </FormDialog>
  );
}
