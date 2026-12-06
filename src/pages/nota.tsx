import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { PageLayout } from '@/components/app-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Chip, Seg } from '@/components/ui/seg';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { GambarFoto } from '@/components/foto-nota';
import { bestMatch, kenaikanHarga, normKey, parseAngka, peringatanNota, summarizeRows, validateRow } from '@/legacy/core.js';
import { bacaBatasNaik } from '@/lib/tampilan';
import { useNota, type Row } from '@/lib/nota';
import { produkAktif, useKulak, type InputNota, type Item, type Toko } from '@/lib/store';
import { angka, cn, hariIni, rupiah } from '@/lib/utils';

type Naik = { dari: number; persen: number } | null;
const teksNaik = (nama: string, n: NonNullable<Naik>, harga: number) => `${nama}: harga naik ${n.persen}% (terakhir ${angka(n.dari)}, sekarang ${angka(harga)})`;

const rowToItem = (row: Row): Item => {
  const nama = String(row.nama).trim();
  return { nama, teks: String(row.teks ?? '').trim() || nama, qty: parseAngka(row.qty, { desimal: true }), harga: parseAngka(row.harga) };
};

export default function Nota() {
  const nota = useNota();
  const { editor, halaman, setEditor, setRow, tambahRow, hapusRow } = nota;
  const db = useKulak((s) => s.db);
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
  const rec = isEdit ? db.pembelian.find((r) => r.id === editor.recId) : null;
  const produkList = produkAktif(db);
  const s = summarizeRows(editor.rows, editor.totalNota) as { total: number; selisih: number | null; errors: number; totalNota: number | null };
  const kosong = editor.rows.length === 0;
  const batasNaik = bacaBatasNaik();
  const naikRow = (row: Row): Naik => {
    const p = Object.values(db.produk).find((x) => x.key === normKey(row.nama));
    return kenaikanHarga(db.pembelian, p, parseAngka(row.harga), batasNaik, isEdit ? editor!.recId : null) as Naik;
  };
  const daftarFoto = isEdit ? editor.fotoUrls ?? [] : halaman.map((h) => h.foto.url);

  function simpan() {
    setMsg('');
    if (s.errors > 0 || kosong) return;
    const items = editor!.rows.map(rowToItem);
    const input: InputNota = { tanggal: editor!.tanggal || hariIni(), supplier: editor!.supplier, tokoSimpan: editor!.toko, items };
    const jalankan = () => {
      try {
        if (!isEdit) {
          const r = simpanPembelian(input, { totalNota: s.totalNota, rawText: nota.notaLines().join('\n'), ...nota.dataFoto() });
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
    const peringatan = peringatanNota({ tanggal: input.tanggal, toko: input.tokoSimpan, items }, db.opname, hariIni()) as string[];
    editor!.rows.forEach((row, i) => { const n = naikRow(row); if (n) peringatan.push(teksNaik(items[i].nama, n, items[i].harga)); });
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
        <ol className="flex flex-col gap-3">
          {editor.rows.map((row, i) => {
            const err = validateRow(row) as Partial<Record<'nama' | 'qty' | 'harga', string>>;
            const first = err.nama ?? err.qty ?? err.harga;
            const lama = Object.values(db.produk).some((p) => p.key === normKey(row.nama));
            const saran = !err.nama && !lama ? (bestMatch(row.nama, produkList) as { nama: string } | null) : null;
            const it = first ? null : rowToItem(row);
            const naik = first ? null : naikRow(row);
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
                  <Input inputMode="decimal" value={row.qty} placeholder="Qty" aria-label={`Qty baris ${i + 1}`} className={cn('w-20', merah('qty'))} title={err.qty} onChange={(e) => setRow(i, { qty: e.target.value }, true)} />
                  <span className="text-[var(--muted)]">×</span>
                  <Input inputMode="numeric" value={row.harga} placeholder="Harga satuan" aria-label={`Harga baris ${i + 1}`} className={cn('flex-1', merah('harga'))} title={err.harga}
                    onChange={(e) => setRow(i, { harga: e.target.value }, true)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (i === editor.rows.length - 1) tambahRow(); } }} />
                  <span className="w-24 text-right text-sm tabular-nums">{it ? angka(it.qty * it.harga) : '—'}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1 pl-7 text-xs">
                  {first ? <Chip tone="bad">{first}</Chip> : lama ? <Chip tone="ok">produk lama</Chip> : <Chip tone="new">produk baru</Chip>}
                  {saran ? <button type="button" className="rounded-full border border-[var(--accent)] px-2 py-0.5 text-[var(--accent)]" onClick={() => setRow(i, { teks: row.teks || row.nama, nama: saran.nama })}>mirip: {saran.nama}?</button> : null}
                  {!first && row.peringatan ? <Chip tone="warn">{row.peringatan}</Chip> : null}
                  {!first && naik ? <Chip tone="warn">harga naik {naik.persen}% (terakhir {angka(naik.dari)})</Chip> : null}
                  {!first && row.peringatan && row.saranHarga ? <button type="button" className="rounded-full border border-[var(--accent)] px-2 py-0.5 text-[var(--accent)]" onClick={() => setRow(i, { harga: row.saranHarga! }, true)}>harga mungkin {angka(Number(row.saranHarga))}?</button> : null}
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
          <p className="mt-2 rounded-xl bg-[var(--danger)]/10 p-2 text-sm text-[var(--danger)]">Selisih {rupiah(Math.abs(s.selisih))}: total hitungan {s.selisih > 0 ? 'lebih kecil' : 'lebih besar'} dari nota. Cek baris yang terlewat atau salah baca.</p>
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
