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
import { barisRagu, bestMatch, cariSelisih, cekHarga, daftarRagu, koreksiDariRows, normKey, parseAngka, peringatanNota, saranKoreksi, summarizeRows, validateRow } from '@/legacy/core.js';
import type { CekHargaHasil as CekHarga, KoreksiTersimpan, SaranSelisih } from '@/legacy/core.js';
import { bacaBatasNaik } from '@/lib/tampilan';
import { useNota, type Row } from '@/lib/nota';
import { produkAktif, useKulak, type InputNota, type Item, type Toko } from '@/lib/store';
import { angka, cn, hariIni, rupiah } from '@/lib/utils';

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
  return { nama, teks: String(row.teks ?? '').trim() || nama, qty: parseAngka(row.qty, { desimal: true }), harga: parseAngka(row.harga) };
};

export default function Nota() {
  // pilih yang dipakai saja (status OCR dan foto mentah tidak memicu render ulang halaman ini)
  const nota = useNota(useShallow((s) => ({
    editor: s.editor, halaman: s.halaman, setEditor: s.setEditor, setRow: s.setRow, tambahRow: s.tambahRow, hapusRow: s.hapusRow,
    bukaKosong: s.bukaKosong, notaLines: s.notaLines, dataFoto: s.dataFoto, selesai: s.selesai,
  })));
  const { editor, halaman, setEditor, setRow, tambahRow, hapusRow } = nota;
  const db = useKulak((s) => s.db);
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
  const [hanyaRagu, setHanyaRagu] = useState(false);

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
  const rec = isEdit ? db.pembelian.find((r) => r.id === editor.recId) : null;
  const s = summarizeRows(editor.rows, editor.totalNota);
  const kosong = editor.rows.length === 0;
  const cekRow = (row: Row): CekHarga => {
    const p = produkPerKey.get(normKey(row.nama));
    const harga = parseAngka(row.harga);
    const kunci = `${p?.id ?? '-'}|${harga}`;
    let c = cacheHarga.get(kunci);
    if (!c) {
      c = cekHarga(db.pembelian, p, harga, { batasPersen: batasNaik, kecualiId: recId });
      cacheHarga.set(kunci, c);
    }
    return c;
  };
  const miripDengan = (nama: string) => {
    if (!cacheMirip.has(nama)) cacheMirip.set(nama, bestMatch(nama, produkList));
    return cacheMirip.get(nama)!;
  };
  // saran untuk selisih total nota (hanya bila semua baris sudah benar, supaya tidak menebak dari baris rusak)
  const saranSelisih = s.errors === 0 && s.selisih != null ? cariSelisih(editor.rows, s.selisih) : [];
  const terapkanSaran = (x: SaranSelisih) => {
    if (x.i == null) return;
    if (x.jenis === 'qty') setRow(x.i, { qty: String(x.nilai) }, true);
    else if (x.jenis === 'harga') setRow(x.i, { harga: String(x.nilai) }, true);
    else if (x.jenis === 'dobel') hapusRow(x.i);
  };
  const daftarFoto = isEdit ? editor.fotoUrls ?? [] : halaman.map((h) => h.foto.url);
  // baris yang OCR-nya kurang yakin: cukup baris ini yang dicek dengan foto
  const ragu = daftarRagu(editor.rows);
  const saringRagu = hanyaRagu && ragu.length > 0;
  // koreksi angka yang sering terjadi di supplier ini (dipelajari dari nota sebelumnya)
  const daftarKoreksi = isEdit ? [] : db.koreksi?.[normKey(editor.supplier)] ?? [];
  const koreksiBaris = editor.rows.map((row) => saranKoreksi(row, daftarKoreksi));
  const jumlahSaranKoreksi = koreksiBaris.reduce((n, k) => n + k.length, 0);
  const pakaiKoreksi = (i: number, k: KoreksiTersimpan) => setRow(i, k.jenis === 'qty' ? { qty: String(k.ke) } : { harga: String(k.ke) }, true);
  const pakaiSemuaKoreksi = () => koreksiBaris.forEach((ks, i) => ks.forEach((k) => pakaiKoreksi(i, k)));

  function simpan() {
    setMsg('');
    if (s.errors > 0 || kosong) return;
    const items = editor!.rows.map(rowToItem);
    const input: InputNota = { tanggal: editor!.tanggal || hariIni(), supplier: editor!.supplier, tokoSimpan: editor!.toko, items };
    const jalankan = () => {
      try {
        if (!isEdit) {
          const koreksi = koreksiDariRows(editor!.rows);
          const r = simpanPembelian(input, { totalNota: s.totalNota, rawText: nota.notaLines().join('\n'), koreksi, ...nota.dataFoto() });
          toast.success(`Tersimpan: ${r.items.length} item ke Toko ${r.tokoSimpan}.`);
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
    const peringatan = peringatanNota({ tanggal: input.tanggal, toko: input.tokoSimpan, items }, db.opname, hariIni());
    editor!.rows.forEach((row, i) => { const t = teksHarga(items[i].nama, cekRow(row), items[i].harga); if (t) peringatan.push(t); });
    if (ragu.length) peringatan.push(`${ragu.length} baris belum dicek (OCR kurang yakin): baris ${[...ragu].sort((a, b) => a - b).map((x) => x + 1).join(', ')}.`);
    if (s.selisih != null && Math.abs(s.selisih) >= 1) peringatan.push(`Total hitungan beda ${rupiah(Math.abs(s.selisih))} dari total di nota.`);
    if (peringatan.length) setCek({ peringatan, lanjut: jalankan });
    else jalankan();
  }

  return (
    <PageLayout title={isEdit ? 'Edit pembelian' : 'Cek nota'} back={isEdit ? '/stok' : '/catat'} bantuan="nota">
      {isEdit ? (
        <p className="rounded-xl bg-[var(--warning)] px-3 py-2 text-sm">{rec ? `Mengedit pembelian ${rec.tanggal} · ${rec.supplier || '-'} · Toko ${rec.tokoSimpan}` : 'Mengedit pembelian'}</p>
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
          <Field label="Simpan ke"><Seg<Toko> label="Toko simpan" value={editor.toko} onChange={(toko) => setEditor({ toko })} options={[{ value: 'A', label: 'Toko A' }, { value: 'B', label: 'Toko B' }]} /></Field>
          <Field label="Total di nota (boleh kosong)"><Input inputMode="numeric" value={editor.totalNota} onChange={(e) => setEditor({ totalNota: e.target.value })} /></Field>
        </div>
        <datalist id="supplier-list">{db.supplier.map((x) => <option key={x} value={x} />)}</datalist>
        <datalist id="produk-list">{produkList.map((p) => <option key={p.id} value={p.nama} />)}</datalist>
      </Card>

      <Card title={`Barang (${editor.rows.length})`}>
        {ragu.length ? (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-[var(--warning)] px-3 py-2 text-sm">
            <span className="flex-1">{ragu.length} baris kurang yakin dibaca (ditandai kuning). Cukup cek baris itu dengan foto nota, lalu tekan Sudah benar atau betulkan angkanya.</span>
            <Button size="sm" variant="outline" aria-pressed={saringRagu} onClick={() => setHanyaRagu(!saringRagu)}>{saringRagu ? 'Tampilkan semua' : 'Hanya yang perlu dicek'}</Button>
          </div>
        ) : null}
        {jumlahSaranKoreksi ? (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-[var(--accent)]/10 px-3 py-2 text-sm">
            <span className="flex-1">{jumlahSaranKoreksi} angka sama dengan salah baca yang pernah dibetulkan di nota {editor.supplier.trim()}. Cek tombol "biasanya ..." di baris itu.</span>
            <Button size="sm" variant="outline" onClick={pakaiSemuaKoreksi}>Pakai semua koreksi</Button>
          </div>
        ) : null}
        <ol className="flex flex-col gap-3">
          {editor.rows.map((row, i) => {
            const curiga = barisRagu(row);
            if (saringRagu && !curiga) return null;
            const err = validateRow(row);
            const first = err.nama ?? err.qty ?? err.harga;
            const lama = produkPerKey.has(normKey(row.nama));
            const saran = !err.nama && !lama ? miripDengan(row.nama) : null;
            const it = first ? null : rowToItem(row);
            const c = cekRow(row);
            const hargaKosong = Boolean(err.harga) && !String(row.harga).trim();
            const showTeks = row.teks && normKey(row.teks) !== normKey(row.nama);
            const merah = (f: 'nama' | 'qty' | 'harga') => (err[f] ? 'border-[var(--danger)]' : '');
            return (
              <li key={i} className={cn('flex flex-col gap-2 rounded-xl border border-[var(--border)] p-2', first && 'bg-[var(--danger)]/5', curiga && !first && 'border-[var(--warning)] bg-[var(--warning)]/20')}>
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
                  <Input inputMode="decimal" value={row.qty} placeholder="Qty" aria-label={`Qty baris ${i + 1}`} className={cn('w-20', merah('qty'))} title={err.qty} onChange={(e) => setRow(i, { qty: e.target.value }, true)} />
                  <span className="text-[var(--muted)]">×</span>
                  <Input inputMode="numeric" value={row.harga} placeholder="Harga satuan" aria-label={`Harga baris ${i + 1}`} className={cn('flex-1', merah('harga'))} title={err.harga}
                    onChange={(e) => setRow(i, { harga: e.target.value }, true)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (i === editor.rows.length - 1) tambahRow(); } }} />
                  <span className="w-24 text-right text-sm tabular-nums">{it ? angka(it.qty * it.harga) : '—'}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1 pl-7 text-xs">
                  {first ? <Chip tone="bad">{first}</Chip> : lama ? <Chip tone="ok">produk lama</Chip> : <Chip tone="new">produk baru</Chip>}
                  {curiga ? <Chip tone="warn">OCR kurang yakin ({row.conf}%), cek dengan foto</Chip> : null}
                  {curiga ? <button type="button" className={tombolSaran} onClick={() => setRow(i, { conf: undefined })}>Sudah benar</button> : null}
                  {koreksiBaris[i].map((k) => (
                    <button key={k.jenis} type="button" className={tombolSaran} onClick={() => pakaiKoreksi(i, k)}>
                      {k.jenis === 'qty' ? 'qty' : 'harga'} {angka(k.dari)} biasanya {angka(k.ke)} ({k.jumlah}× dibetulkan)
                    </button>
                  ))}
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
                </div>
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
