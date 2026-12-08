import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { useShallow } from 'zustand/react/shallow';
import { Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { PageLayout } from '@/components/app-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Chip, Seg } from '@/components/ui/seg';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { GambarFoto } from '@/components/foto-nota';
import { bestMatch, cariSelisih, cekHarga, kemasanDiTeks, konversiKemasan, normKey, parseAngka, peringatanNota, summarizeRows, tambahHari, validateRow } from '@/legacy/core.js';
import { bacaBatasNaik } from '@/lib/tampilan';
import { useNota, type Row } from '@/lib/nota';
import { produkAktif, useKulak, type InputNota, type Item, type Toko } from '@/lib/store';
import { angka, cn, hariIni, rupiah } from '@/lib/utils';
import { useToko } from '@/lib/toko';

type Ubah = { dari: number; persen: number } | null;
type CekHarga = {
  terakhir: number | null;
  termurah: { harga: number; supplier: string; tanggal: string } | null;
  naik: Ubah; turun: Ubah;
  salahBaca: { saran: number | null } | null;
};
type SaranSelisih = { jenis: 'qty' | 'harga' | 'dobel' | 'terlewat'; i?: number; nilai?: number; teks: string };

// Peringatan harga untuk dialog "Periksa dulu" sebelum simpan
function teksHarga(nama: string, c: CekHarga, harga: number): string | null {
  if (c.salahBaca) return `${nama}: harga ${angka(harga)} jauh dari biasanya (terakhir ${angka(c.terakhir)}). Mungkin salah baca${c.salahBaca.saran ? `, seharusnya ${angka(c.salahBaca.saran)}?` : '.'}`;
  if (c.naik) return `${nama}: harga naik ${c.naik.persen}% (terakhir ${angka(c.naik.dari)}, sekarang ${angka(harga)})`;
  if (c.turun) return `${nama}: harga turun ${c.turun.persen}% (terakhir ${angka(c.turun.dari)}, sekarang ${angka(harga)}). Pastikan tidak salah baca.`;
  return null;
}

const tombolSaran = 'rounded-full border border-[var(--accent)] px-2 py-0.5 text-[var(--accent)]';

const rowToItem = (row: Row): Item => {
  const nama = String(row.nama).trim();
  const alokasi = row.alokasi ? Object.fromEntries(Object.entries(row.alokasi).map(([k, v]) => [k, parseAngka(v, { desimal: true })]).filter(([, n]) => Number(n) > 0)) as Record<string, number> : null;
  return { nama, teks: String(row.teks ?? '').trim() || nama, qty: parseAngka(row.qty, { desimal: true }), harga: parseAngka(row.harga), alokasi: alokasi && Object.keys(alokasi).length ? alokasi : null };
};

export default function Nota() {
  // pilih yang dipakai saja (status OCR dan foto mentah tidak memicu render ulang halaman ini)
  const nota = useNota(useShallow((s) => ({
    editor: s.editor, halaman: s.halaman, setEditor: s.setEditor, setRow: s.setRow, tambahRow: s.tambahRow, hapusRow: s.hapusRow,
    bukaKosong: s.bukaKosong, notaLines: s.notaLines, dataFoto: s.dataFoto, selesai: s.selesai,
  })));
  const { editor, halaman, setEditor, setRow, tambahRow, hapusRow } = nota;
  const db = useKulak((s) => s.db);
  const tk = useToko();
  const recId = editor?.mode === 'edit' ? editor.recId : null;
  const batasNaik = useMemo(() => bacaBatasNaik(), []);
  // Dihitung sekali per perubahan db, bukan per baris per ketikan
  const produkList = useMemo(() => produkAktif(db), [db]);
  const produkPerKey = useMemo(() => {
    const m = new Map<string, (typeof db.produk)[number]>();
    for (const p of Object.values(db.produk)) if (!m.has(p.key)) m.set(p.key, p);
    return m;
  }, [db]);
  // Cache cek harga per (produk, harga) dan saran produk mirip per nama: saat mengetik di satu baris,
  // baris lain tidak menghitung ulang riwayat harga (yang memindai semua pembelian).
  const cacheHarga = useMemo(() => new Map<string, CekHarga>(), [db, recId, batasNaik]);
  const cacheMirip = useMemo(() => new Map<string, { nama: string } | null>(), [produkList]);
  const simpanPembelian = useKulak((s) => s.simpanPembelian);
  const simpanEdit = useKulak((s) => s.simpanEdit);
  const nav = useNavigate();
  const [msg, setMsg] = useState('');
  const [cek, setCek] = useState<{ peringatan: string[]; lanjut: () => void } | null>(null);

  if (!editor) {
    return (
      <PageLayout title="Nota" bantuan="nota">
        <Card><p className="text-sm text-[var(--muted)]">Belum ada nota yang dibuka.</p>
          <div className="mt-3 flex gap-2"><Button onClick={() => nav('/catat')}>Foto nota</Button><Button variant="outline" onClick={() => { nota.bukaKosong(); }}>Isi tabel kosong</Button></div>
        </Card>
      </PageLayout>
    );
  }

  const isEdit = editor.mode === 'edit';
  // toko utama nota: bila toko yang dipilih sudah diarsipkan, pakai toko aktif pertama
  const tokoPakai = tk.aktif.some((x) => x.kode === editor.toko) || (isEdit && tk.semua.some((x) => x.kode === editor.toko)) ? editor.toko : (tk.aktif[0]?.kode ?? editor.toko);
  const tokoOpsi = isEdit && !tk.aktif.some((x) => x.kode === tokoPakai) ? [...tk.opsi, { value: tokoPakai, label: `${tk.nama(tokoPakai)} (arsip)` }] : tk.opsi;
  const rec = isEdit ? db.pembelian.find((r) => r.id === editor.recId) : null;
  const s = summarizeRows(editor.rows, editor.totalNota) as { total: number; selisih: number | null; errors: number; totalNota: number | null };
  const kosong = editor.rows.length === 0;
  const cekRow = (row: Row): CekHarga => {
    const p = produkPerKey.get(normKey(row.nama));
    const harga = parseAngka(row.harga);
    const kunci = `${p?.id ?? '-'}|${harga}`;
    let c = cacheHarga.get(kunci);
    if (!c) {
      c = cekHarga(db.pembelian, p, harga, { batasPersen: batasNaik, kecualiId: recId }) as CekHarga;
      cacheHarga.set(kunci, c);
    }
    return c;
  };
  const miripDengan = (nama: string) => {
    if (!cacheMirip.has(nama)) cacheMirip.set(nama, bestMatch(nama, produkList) as { nama: string } | null);
    return cacheMirip.get(nama)!;
  };
  // saran untuk selisih total nota (hanya bila semua baris sudah benar, supaya tidak menebak dari baris rusak)
  const saranSelisih = s.errors === 0 && s.selisih != null ? (cariSelisih(editor.rows, s.selisih) as SaranSelisih[]) : [];
  const terapkanSaran = (x: SaranSelisih) => {
    if (x.i == null) return;
    if (x.jenis === 'qty') setRow(x.i, { qty: String(x.nilai) }, true);
    else if (x.jenis === 'harga') setRow(x.i, { harga: String(x.nilai) }, true);
    else if (x.jenis === 'dobel') hapusRow(x.i);
  };
  // Baris dibeli per kemasan (dus) → satuan dasar stok: qty × isi, harga ÷ isi. Bisa dibatalkan.
  const keKemasan = (i: number, row: Row, p: { kemasan?: string | null; isi?: number | null }) => {
    const k = konversiKemasan(row, p.isi);
    if (!k || !p.kemasan || !p.isi) return;
    setRow(i, {
      qty: k.qty, harga: k.harga, ...(k.alokasi ? { alokasi: k.alokasi } : {}),
      kemasanAsal: { qty: row.qty, harga: row.harga, ...(row.alokasi ? { alokasi: row.alokasi } : {}), kemasan: p.kemasan, isi: p.isi, selisih: k.selisih },
    }, true);
  };
  const batalKemasan = (i: number, row: Row) => {
    const a = row.kemasanAsal;
    if (!a) return;
    setRow(i, { qty: a.qty, harga: a.harga, alokasi: a.alokasi, kemasanAsal: undefined }, true);
  };
  const daftarFoto = isEdit ? editor.fotoUrls ?? [] : halaman.map((h) => h.foto.url);

  function simpan() {
    setMsg('');
    if (s.errors > 0 || kosong) return;
    const items = editor!.rows.map(rowToItem);
    const tempo = !isEdit && editor!.bayar === 'tempo';
    const input: InputNota = { tanggal: editor!.tanggal || hariIni(), supplier: editor!.supplier, tokoSimpan: tokoPakai, items, bayar: tempo ? 'tempo' : 'lunas', jatuhTempo: tempo ? editor!.jatuhTempo || null : null };
    if (tempo && !input.jatuhTempo) { setMsg('Isi tanggal jatuh tempo untuk nota tempo.'); return; }
    if (tempo && input.jatuhTempo! < input.tanggal) { setMsg('Jatuh tempo tidak boleh sebelum tanggal nota.'); return; }
    const jalankan = () => {
      try {
        if (!isEdit) {
          const r = simpanPembelian(input, { totalNota: s.totalNota, rawText: nota.notaLines().join('\n'), ...nota.dataFoto() });
          toast.success(`Tersimpan: ${r.items.length} item.`);
        } else {
          const alasan = editor!.alasan.trim();
          if (!alasan) throw new Error('Isi alasan edit dulu.');
          if (!rec) throw new Error('Pembelian tidak ditemukan. Coba sinkron ulang.');
          simpanEdit(rec, input, alasan, s.totalNota);
          toast.success('Perubahan tersimpan.');
        }
        nota.selesai();
        nav('/stok');
      } catch (err) {
        setMsg((err as Error).message);
      }
    };
    // peringatan: tanggal mundur / masa depan, dan produk yang sudah di-opname setelah tanggal nota
    const peringatan = peringatanNota({ tanggal: input.tanggal, toko: input.tokoSimpan, items }, db.opname, hariIni()) as string[];
    editor!.rows.forEach((row, i) => { const t = teksHarga(items[i].nama, cekRow(row), items[i].harga); if (t) peringatan.push(t); });
    if (s.selisih != null && Math.abs(s.selisih) >= 1) peringatan.push(`Total hitungan beda ${rupiah(Math.abs(s.selisih))} dari total di nota.`);
    if (peringatan.length) setCek({ peringatan, lanjut: jalankan });
    else jalankan();
  }

  return (
    <PageLayout title={isEdit ? 'Edit pembelian' : 'Cek nota'} back={isEdit ? '/stok' : '/catat'} bantuan="nota">
      {isEdit ? (
        <p className="rounded-xl bg-[var(--warning)] px-3 py-2 text-sm">{rec ? `Mengedit pembelian ${rec.tanggal} · ${rec.supplier || '-'} · ${tk.nama(rec.tokoSimpan)}` : 'Mengedit pembelian'}</p>
      ) : null}

      <details className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 text-sm">
        <summary className="cursor-pointer">{daftarFoto.length > 1 ? `Lihat foto nota (${daftarFoto.length})` : 'Lihat foto nota'}</summary>
        <div className="mt-2 flex flex-col gap-2">
          {daftarFoto.length ? daftarFoto.map((u, i) => (isEdit ? <GambarFoto key={u} url={u} alt={`Foto nota ${i + 1}`} /> : <img key={u} src={u} alt={`Foto nota ${i + 1}`} className="w-full rounded-xl border border-[var(--border)]" />))
            : <p className="text-xs text-[var(--muted)]">Tidak ada foto. Cocokkan dengan nota fisik.</p>}
        </div>
      </details>

      <Card>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Toko penjual (supplier)">
            <Input list="supplier-list" value={editor.supplier} onChange={(e) => setEditor({ supplier: e.target.value })} autoComplete="off" />
          </Field>
          <Field label="Tanggal nota"><Input type="date" value={editor.tanggal} onChange={(e) => setEditor({ tanggal: e.target.value })} /></Field>
          <Field label={tk.aktif.length > 1 ? 'Simpan ke (toko utama nota)' : 'Simpan ke'}><Seg<Toko> label="Toko simpan" value={tokoPakai} onChange={(toko) => setEditor({ toko })} options={tokoOpsi} /></Field>
          <Field label="Total di nota (boleh kosong)"><Input inputMode="numeric" value={editor.totalNota} onChange={(e) => setEditor({ totalNota: e.target.value })} /></Field>
          {!isEdit ? (
            <Field label="Pembayaran" hint={editor.bayar === 'tempo' ? 'Masuk daftar Utang supplier sampai ditandai lunas.' : undefined}>
              <Seg<'lunas' | 'tempo'> label="Status pembayaran" value={editor.bayar ?? 'lunas'} options={[{ value: 'lunas', label: 'Lunas' }, { value: 'tempo', label: 'Tempo (utang)' }]}
                onChange={(bayar) => setEditor({ bayar, jatuhTempo: editor.jatuhTempo || tambahHari(editor.tanggal || hariIni(), 14) })} />
            </Field>
          ) : null}
          {!isEdit && editor.bayar === 'tempo' ? (
            <Field label="Jatuh tempo">
              <Input type="date" value={editor.jatuhTempo ?? ''} min={editor.tanggal || undefined} onChange={(e) => setEditor({ jatuhTempo: e.target.value })} />
              <span className="flex flex-wrap gap-1 text-xs">
                {[7, 14, 30].map((n) => (
                  <button key={n} type="button" className={tombolSaran} onClick={() => setEditor({ jatuhTempo: tambahHari(editor.tanggal || hariIni(), n) })}>{n} hari</button>
                ))}
              </span>
            </Field>
          ) : null}
        </div>
        <datalist id="supplier-list">{db.supplier.map((x) => <option key={x} value={x} />)}</datalist>
        <datalist id="produk-list">{produkList.map((p) => <option key={p.id} value={p.nama} />)}</datalist>
      </Card>

      <Card title={`Barang (${editor.rows.length})`}>
        <ol className="flex flex-col gap-3">
          {editor.rows.map((row, i) => {
            const err = validateRow(row) as Partial<Record<'nama' | 'qty' | 'harga', string>>;
            const first = err.nama ?? err.qty ?? err.harga;
            const prod = produkPerKey.get(normKey(row.nama));
            const lama = Boolean(prod);
            const bisaKemasan = Boolean(prod?.kemasan && prod.isi && !row.kemasanAsal);
            const kemasanTertulis = bisaKemasan && kemasanDiTeks(row.teks || row.nama, prod!.kemasan);
            const saran = !err.nama && !lama ? miripDengan(row.nama) : null;
            const it = first ? null : rowToItem(row);
            const c = cekRow(row);
            const hargaKosong = Boolean(err.harga) && !String(row.harga).trim();
            const showTeks = row.teks && normKey(row.teks) !== normKey(row.nama);
            const merah = (f: 'nama' | 'qty' | 'harga') => (err[f] ? 'border-[var(--danger)]' : '');
            return (
              <li key={i} className={cn('flex flex-col gap-2 rounded-xl border border-[var(--border)] p-2', first && 'bg-[var(--danger)]/5')}>
                <div className="flex items-start gap-2">
                  <span className="w-5 pt-2 text-xs text-[var(--muted)]">{i + 1}</span>
                  <div className="flex flex-1 flex-col gap-1">
                    <Input list="produk-list" value={row.nama} placeholder="Nama produk" aria-label={`Nama produk baris ${i + 1}`} className={merah('nama')} title={err.nama}
                      onChange={(e) => setRow(i, { nama: e.target.value })} autoComplete="off" />
                    {showTeks ? <span className="text-xs text-[var(--muted)]">di nota: {row.teks}</span> : null}
                  </div>
                  <button type="button" onClick={() => hapusRow(i)} aria-label={`Hapus baris ${i + 1}`} className="rounded-full p-2 text-[var(--muted)] hover:bg-[var(--border)]"><X className="size-4" /></button>
                </div>
                <div className="flex items-center gap-2 pl-7">
                  <Input inputMode="decimal" value={row.qty} placeholder="Qty" aria-label={`Qty baris ${i + 1}`} className={cn('w-20', merah('qty'))} title={err.qty} onChange={(e) => setRow(i, { qty: e.target.value, kemasanAsal: undefined }, true)} />
                  <span className="text-[var(--muted)]">×</span>
                  <Input inputMode="numeric" value={row.harga} placeholder="Harga satuan" aria-label={`Harga baris ${i + 1}`} className={cn('flex-1', merah('harga'))} title={err.harga}
                    onChange={(e) => setRow(i, { harga: e.target.value, kemasanAsal: undefined }, true)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (i === editor.rows.length - 1) tambahRow(); } }} />
                  <span className="w-24 text-right text-sm tabular-nums">{it ? angka(it.qty * it.harga) : '—'}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1 pl-7 text-xs">
                  {first ? <Chip tone="bad">{first}</Chip> : lama ? <Chip tone="ok">produk lama</Chip> : <Chip tone="new">produk baru</Chip>}
                  {saran ? <button type="button" className="rounded-full border border-[var(--accent)] px-2 py-0.5 text-[var(--accent)]" onClick={() => setRow(i, { teks: row.teks || row.nama, nama: saran.nama })}>mirip: {saran.nama}?</button> : null}
                  {!first && row.peringatan ? <Chip tone="warn">{row.peringatan}</Chip> : null}
                  {!first && row.peringatan && row.saranHarga ? <button type="button" className={tombolSaran} onClick={() => setRow(i, { harga: row.saranHarga! }, true)}>{row.diskon ? `pakai harga bersih ${angka(Number(row.saranHarga))}?` : `harga mungkin ${angka(Number(row.saranHarga))}?`}</button> : null}
                  {!first && row.peringatan && row.saranQty ? <button type="button" className={tombolSaran} onClick={() => setRow(i, { qty: row.saranQty! }, true)}>qty mungkin {row.saranQty}?</button> : null}
                  {!first && c.salahBaca ? <Chip tone="bad">harga jauh dari biasanya (terakhir {angka(c.terakhir)})</Chip> : null}
                  {!first && c.salahBaca?.saran ? <button type="button" className={tombolSaran} onClick={() => setRow(i, { harga: String(c.salahBaca!.saran) }, true)}>mungkin {angka(c.salahBaca.saran)}?</button> : null}
                  {!first && c.naik ? <Chip tone="warn">harga naik {c.naik.persen}% (terakhir {angka(c.naik.dari)})</Chip> : null}
                  {!first && c.turun ? <Chip tone="warn">harga turun {c.turun.persen}% (terakhir {angka(c.turun.dari)})</Chip> : null}
                  {hargaKosong && c.terakhir ? <button type="button" className={tombolSaran} onClick={() => setRow(i, { harga: String(c.terakhir) }, true)}>pakai harga terakhir {angka(c.terakhir)}?</button> : null}
                  {!first && !c.salahBaca && !c.naik && !c.turun && c.terakhir != null && c.terakhir !== parseAngka(row.harga) ? <Chip>terakhir {angka(c.terakhir)}</Chip> : null}
                  {!first && c.termurah && c.termurah.harga < parseAngka(row.harga) ? <Chip>termurah {angka(c.termurah.harga)}{c.termurah.supplier ? ` di ${c.termurah.supplier}` : ''}</Chip> : null}
                  {row.diskon && !row.peringatan ? <Chip>diskon {angka(Number(row.diskon))} di nota</Chip> : null}
                  {bisaKemasan && !first ? (
                    <button type="button" className={kemasanTertulis ? 'rounded-full border border-amber-500 bg-[var(--warning)] px-2 py-0.5' : tombolSaran} onClick={() => keKemasan(i, row, prod!)}>
                      {kemasanTertulis ? `di nota per ${prod!.kemasan}: ` : `beli per ${prod!.kemasan}? `}jadikan ×{angka(prod!.isi!)}{prod!.satuan ? ` ${prod!.satuan}` : ''}
                    </button>
                  ) : null}
                  {row.kemasanAsal ? (
                    <>
                      <Chip>dari {row.kemasanAsal.qty} {row.kemasanAsal.kemasan} × {angka(parseAngka(row.kemasanAsal.harga))}</Chip>
                      {row.kemasanAsal.selisih ? <Chip tone="warn">harga dibulatkan, subtotal {row.kemasanAsal.selisih > 0 ? '+' : ''}{angka(row.kemasanAsal.selisih)}</Chip> : null}
                      <button type="button" className={tombolSaran} onClick={() => batalKemasan(i, row)}>batalkan konversi</button>
                    </>
                  ) : null}
                  {tk.aktif.length > 1 ? (
                    <button type="button" className={tombolSaran} onClick={() => {
                      setRow(i, { alokasi: row.alokasi ? undefined : { [tokoPakai]: row.qty } });
                    }}>{row.alokasi ? `dibagi: ${Object.entries(row.alokasi).filter(([, v]) => Number(v) > 0).map(([k, v]) => `${tk.nama(k)} ${v}`).join(' · ')} (batalkan)` : 'bagi / pindah toko'}</button>
                  ) : null}
                </div>
                {row.alokasi ? (
                  <div className="ml-7 flex flex-wrap items-end gap-2 rounded-xl bg-[var(--background)] p-2">
                    {tk.aktif.map((x) => (
                      <label key={x.kode} className="flex flex-col text-xs text-[var(--muted)]">
                        {x.nama}
                        <Input inputMode="decimal" className="w-20" aria-label={`Qty ${x.nama} baris ${i + 1}`} value={row.alokasi?.[x.kode] ?? ''} placeholder="0"
                          onChange={(e) => setRow(i, { alokasi: { ...row.alokasi, [x.kode]: e.target.value } })} />
                      </label>
                    ))}
                    <span className="pb-2 text-xs text-[var(--muted)]">Jumlah harus {row.qty || '…'}</span>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
        <Button variant="outline" className="mt-3" onClick={tambahRow}><Plus className="size-4" /> Tambah barang</Button>
      </Card>

      <Card>
        <div className="flex items-center justify-between"><span className="text-sm text-[var(--muted)]">Total hitungan</span><b className="text-xl tabular-nums">{rupiah(s.total)}</b></div>
        {s.selisih != null && Math.abs(s.selisih) >= 1 ? (
          <div className="mt-2 rounded-xl bg-[var(--danger)]/10 p-2 text-sm text-[var(--danger)]">
            <p>Selisih {rupiah(Math.abs(s.selisih))}: total hitungan {s.selisih > 0 ? 'lebih kecil' : 'lebih besar'} dari nota. Cek baris yang terlewat atau salah baca.</p>
            {saranSelisih.length ? (
              <ul className="mt-2 flex flex-col gap-1 text-[var(--foreground)]">
                {saranSelisih.map((x) => (
                  <li key={x.teks} className="flex flex-wrap items-center gap-2">
                    <span>{x.jenis === 'terlewat' ? x.teks : `Mungkin: ${x.teks}`}</span>
                    {x.i != null ? <button type="button" className={tombolSaran} onClick={() => terapkanSaran(x)}>{x.jenis === 'dobel' ? 'Hapus' : 'Pakai'}</button> : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
        {isEdit ? <div className="mt-3"><Field label="Alasan edit (wajib)"><Input value={editor.alasan} onChange={(e) => setEditor({ alasan: e.target.value })} placeholder="mis. salah ketik harga" /></Field></div> : null}
        <p className="mt-2 text-sm text-[var(--muted)]">{msg || (kosong ? 'Tambahkan minimal satu baris.' : s.errors > 0 ? `${s.errors} baris belum benar (ditandai merah).` : `${editor.rows.length} baris siap disimpan.`)}</p>
        <div className="mt-3 flex gap-2">
          <Button onClick={simpan} disabled={s.errors > 0 || kosong}>{isEdit ? 'Simpan perubahan' : 'Simpan pembelian'}</Button>
          {isEdit ? <Button variant="outline" onClick={() => { nota.selesai(); nav('/stok'); }}>Batal edit</Button> : null}
        </div>
      </Card>

      <ConfirmDialog
        open={Boolean(cek)}
        onOpenChange={(v) => !v && setCek(null)}
        title="Periksa dulu"
        confirmLabel="Tetap simpan"
        onConfirm={() => { const c = cek; setCek(null); c?.lanjut(); }}
      >
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">{cek?.peringatan.map((p) => <li key={p}>{p}</li>)}</ul>
      </ConfirmDialog>
    </PageLayout>
  );
}
