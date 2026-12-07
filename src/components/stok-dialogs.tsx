// Dialog stok yang dipakai di beberapa halaman (Stok, Pindah, Opname, Beranda): pindah, sesuaikan, detail produk.
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FormDialog } from '@/components/form-dialog';
import { Dialog } from '@/components/ui/dialog';
import { DataTable } from '@/components/ui/data-table';
import { Field, Input } from '@/components/ui/input';
import { Seg } from '@/components/ui/seg';
import { Button } from '@/components/ui/button';
import { detailProduk, kartuStok, parseAngka, seriHarga } from '@/legacy/core.js';
import { GrafikHarga } from '@/components/grafik-harga';
import { api, getMode } from '@/lib/api';
import { stokDari, useKulak, type Sebab, type Toko } from '@/lib/store';
import { angka, cn, rupiah } from '@/lib/utils';

type Buka = { produkId: number | null; tutup: () => void };

export function PindahDialog({ produkId, tutup }: Buka) {
  const db = useKulak((s) => s.db);
  const pindah = useKulak((s) => s.pindah);
  const s = produkId != null ? stokDari(db, produkId) : { A: 0, B: 0 };
  const [dari, setDari] = useState<Toko | null>(null);
  const asal: Toko = dari ?? (s.A >= s.B ? 'A' : 'B');
  const ke: Toko = asal === 'A' ? 'B' : 'A';
  const p = produkId != null ? db.produk[produkId] : null;
  return (
    <FormDialog
      open={produkId != null}
      onOpenChange={(v) => { if (!v) { setDari(null); tutup(); } }}
      title={`Pindah stok: ${p?.nama ?? ''}`}
      description={`Stok sekarang: Toko A ${angka(s.A)} · Toko B ${angka(s.B)}`}
      submitLabel="Pindahkan"
      onSubmit={(fd) => {
        const qty = parseAngka(String(fd.get('qty') ?? ''), { desimal: true });
        if (!Number.isFinite(qty) || qty <= 0) throw new Error('Isi jumlah yang dipindah (lebih dari 0).');
        if (qty > s[asal] && !confirm(`Stok tercatat di Toko ${asal} hanya ${angka(s[asal])}. Tetap pindahkan ${angka(qty)}? Stok Toko ${asal} akan minus.`)) throw new Error('Dibatalkan.');
        pindah(produkId!, asal, qty, String(fd.get('alasan') ?? ''));
        toast.success(`${angka(qty)} ${p?.nama} dipindah dari Toko ${asal} ke Toko ${ke}.`);
        setDari(null);
      }}
    >
      <Field label="Dari"><Seg label="Toko asal" value={asal} onChange={setDari} options={[{ value: 'A', label: 'Toko A' }, { value: 'B', label: 'Toko B' }]} /></Field>
      <p className="text-sm text-[var(--muted)]">Ke <b>Toko {ke}</b></p>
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
  const s = produkId != null ? stokDari(db, produkId) : { A: 0, B: 0 };
  const asal: Toko = toko ?? (s.A >= s.B ? 'A' : 'B');
  const p = produkId != null ? db.produk[produkId] : null;
  const reset = () => { setToko(null); setSebab('rusak'); };
  return (
    <FormDialog
      open={produkId != null}
      onOpenChange={(v) => { if (!v) { reset(); tutup(); } }}
      title={`Barang rusak / hilang: ${p?.nama ?? ''}`}
      description={`Stok sekarang: Toko A ${angka(s.A)} · Toko B ${angka(s.B)}. Stok berkurang sebesar jumlah ini.`}
      submitLabel="Kurangi stok"
      onSubmit={(fd) => {
        const qty = parseAngka(String(fd.get('qty') ?? ''), { desimal: true });
        if (!Number.isFinite(qty) || qty <= 0) throw new Error('Isi jumlah yang berkurang (lebih dari 0).');
        if (qty > s[asal] && !confirm(`Stok tercatat di Toko ${asal} hanya ${angka(s[asal])}. Tetap kurangi ${angka(qty)}? Stok akan minus.`)) throw new Error('Dibatalkan.');
        keluar(produkId!, asal, qty, sebab, String(fd.get('alasan') ?? ''));
        toast.success(`${angka(qty)} ${p?.nama} dikurangi dari Toko ${asal} (${sebab}).`);
        reset();
      }}
    >
      <Field label="Toko"><Seg label="Toko" value={asal} onChange={setToko} options={[{ value: 'A', label: 'Toko A' }, { value: 'B', label: 'Toko B' }]} /></Field>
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
  const baris = q.data ? kartuStok<MutasiKartu>(q.data.mutasi) : [];
  return (
    <Dialog open={produkId != null} onOpenChange={(v) => !v && tutup()} title={`Kartu stok: ${p?.nama ?? ''}`} description="Setiap perubahan stok, urut waktu, dengan saldo sesudahnya." sheet>
      {q.isPending ? <p className="text-sm text-[var(--muted)]">Memuat…</p> : null}
      {q.isError ? <p role="alert" className="text-sm text-[var(--danger)]">{(q.error as Error).message === 'Failed to fetch' ? 'Kartu stok perlu internet.' : (q.error as Error).message} Produk yang baru dibuat di HP muncul setelah tersinkron.</p> : null}
      {q.data && !baris.length ? <p className="text-sm text-[var(--muted)]">Belum ada mutasi.</p> : null}
      {baris.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-[var(--muted)]"><th className="py-1 pr-2">Waktu</th><th className="pr-2">Keterangan</th><th className="pr-2">Toko</th><th className="pr-2 text-right">Ubah</th><th className="pr-2 text-right">Saldo A</th><th className="text-right">Saldo B</th></tr></thead>
            <tbody>
              {[...baris].reverse().map((m) => (
                <tr key={m.id} className="border-t border-[var(--border)] align-top">
                  <td className="py-1 pr-2 whitespace-nowrap text-xs text-[var(--muted)]">{m.waktu}</td>
                  <td className="pr-2">{m.ket}</td>
                  <td className="pr-2">{m.toko}</td>
                  <td className={cn('pr-2 text-right tabular-nums', m.delta < 0 ? 'text-[var(--danger)]' : 'text-[var(--ok)]')}>{m.delta > 0 ? '+' : ''}{angka(m.delta)}</td>
                  <td className="pr-2 text-right tabular-nums">{angka(m.saldoA)}</td>
                  <td className="text-right tabular-nums">{angka(m.saldoB)}</td>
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
  const [toko, setToko] = useState<Toko>('A');
  const p = produkId != null ? db.produk[produkId] : null;
  const s = produkId != null ? stokDari(db, produkId) : { A: 0, B: 0 };
  return (
    <FormDialog
      open={produkId != null}
      onOpenChange={(v) => { if (!v) { setToko('A'); tutup(); } }}
      title={`Sesuaikan stok: ${p?.nama ?? ''}`}
      description="Isi jumlah yang benar-benar ada di rak, lalu tulis alasannya."
      submitLabel="Simpan penyesuaian"
      onSubmit={(fd) => {
        const qtyBaru = parseAngka(String(fd.get('qty') ?? ''), { desimal: true });
        const alasan = String(fd.get('alasan') ?? '').trim();
        if (!Number.isFinite(qtyBaru) || qtyBaru < 0) throw new Error('Isi stok sebenarnya dengan angka 0 atau lebih.');
        if (!alasan) throw new Error('Isi alasan penyesuaian.');
        opname(produkId!, toko, qtyBaru, alasan);
        toast.success(`Stok ${p?.nama} di Toko ${toko} disesuaikan ke ${angka(qtyBaru)}.`);
        setToko('A');
      }}
    >
      <Field label="Toko"><Seg label="Toko" value={toko} onChange={setToko} options={[{ value: 'A', label: 'Toko A' }, { value: 'B', label: 'Toko B' }]} /></Field>
      <p className="text-sm text-[var(--muted)]">Stok tercatat: <b>{angka(s[toko])}</b></p>
      <Field label="Stok sebenarnya"><Input name="qty" inputMode="decimal" autoFocus required /></Field>
      <Field label="Alasan"><Input name="alasan" required placeholder="mis. rusak, hilang, salah hitung" /></Field>
    </FormDialog>
  );
}

export function DetailProdukDialog({ produkId, tutup, onPindah, onOpname, onKeluar, onKartu }: Buka & { onPindah: (id: number) => void; onOpname: (id: number) => void; onKeluar: (id: number) => void; onKartu: (id: number) => void }) {
  const db = useKulak((s) => s.db);
  const setBatas = useKulak((s) => s.setBatas);
  const p = produkId != null ? db.produk[produkId] : null;
  const s = produkId != null ? stokDari(db, produkId) : { A: 0, B: 0 };
  // detailProduk memindai semua pembelian: hitung ulang hanya bila pembelian atau produk berubah
  const d = useMemo(() => (p ? detailProduk(db.pembelian, p) : null), [db.pembelian, p]);
  const seri = useMemo(() => seriHarga(d?.riwayat), [d]);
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
        const minA = baca(fd.get('minA'));
        const minB = baca(fd.get('minB'));
        if ([minA, minB].some((m) => m !== null && (!Number.isFinite(m) || m < 0))) throw new Error('Isi angka 0 atau lebih, atau kosongkan.');
        setBatas(produkId!, minA, minB);
        toast.success('Batas minimum tersimpan.');
      }}
    >
      <div className="grid grid-cols-2 gap-2 text-sm">
        {[['Toko A', angka(s.A)], ['Toko B', angka(s.B)], ['Harga terakhir', d?.hargaTerakhir == null ? '—' : rupiah(d.hargaTerakhir)], ['Harga rata-rata', d?.hargaRata == null ? '—' : rupiah(d.hargaRata)]].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-[var(--background)] p-2"><small className="text-[var(--muted)]">{k}</small><p className="font-semibold tabular-nums">{v}</p></div>
        ))}
      </div>
      {d?.jumlahBeli ? <p className="text-xs text-[var(--muted)]">Dibeli {d.jumlahBeli}× · total {angka(d.qtyTotal)} · harga {rupiah(d.hargaMin)} – {rupiah(d.hargaMax)}</p> : null}
      <h3 className="font-medium">Batas minimum</h3>
      <p className="text-xs text-[var(--muted)]">Bila stok sama dengan atau di bawah angka ini, barang masuk daftar <b>Perlu kulak</b>. Kosongkan untuk tanpa batas.</p>
      <div className="grid grid-cols-2 gap-3" key={produkId ?? 'x'}>
        <Field label="Toko A"><Input name="minA" inputMode="decimal" defaultValue={b?.A ?? ''} placeholder="tanpa batas" /></Field>
        <Field label="Toko B"><Input name="minB" inputMode="decimal" defaultValue={b?.B ?? ''} placeholder="tanpa batas" /></Field>
      </div>
      <h3 className="font-medium">Grafik harga beli</h3>
      <GrafikHarga key={produkId ?? 'x'} seri={seri} />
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
