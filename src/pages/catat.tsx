import { memo, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useShallow } from 'zustand/react/shallow';
import { Camera, ImagePlus, RotateCcw } from 'lucide-react';
import { PageLayout } from '@/components/app-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/seg';
import { Dialog } from '@/components/ui/dialog';
import { IsiBantuan } from '@/components/bantuan';
import { adaOcrDi, MAKS_FOTO, pasanganFoto, useNota, type Halaman, type StatusBaris } from '@/lib/nota';
import { useKulak } from '@/lib/store';
import { cn } from '@/lib/utils';

type Contoh = { file: string; files?: string[]; judul: string; ket: string };

// Potongan gambar satu baris OCR, digambar dari foto aslinya
// memo: tidak digambar ulang saat halaman ter-render karena hal lain
const Potongan = memo(function Potongan({ h, i }: { h: Halaman; i: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !h.ocr || !h.foto.bitmap) return;
    const [x0, y0, x1, y1] = h.ocr.lines[i].bbox;
    const pad = 4;
    const sx = Math.max(0, x0 - pad);
    const sy = Math.max(0, y0 - pad);
    const sw = Math.min(h.foto.width - sx, x1 - x0 + pad * 2);
    const sh = Math.min(h.foto.height - sy, y1 - y0 + pad * 2);
    const scale = Math.min(1, 700 / sw);
    cv.width = Math.max(1, Math.round(sw * scale));
    cv.height = Math.max(1, Math.round(sh * scale));
    cv.getContext('2d')?.drawImage(h.foto.bitmap, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
  }, [h, i]);
  return <canvas ref={ref} className="max-w-full rounded border border-[var(--border)] bg-white" aria-label={`Potongan gambar baris ${i + 1}`} />;
});

const LABEL_STATUS: Record<StatusBaris['jenis'], { teks: string; tone: 'ok' | 'warn' | 'new' | 'bad' | null }> = {
  satu: { teks: 'barang lengkap', tone: 'ok' },
  nama: { teks: 'nama, pasangan: harga di bawah', tone: 'ok' },
  qty: { teks: 'harga, pasangan: nama di atas', tone: 'ok' },
  'yatim-nama': { teks: 'nama belum punya harga', tone: 'warn' },
  'yatim-qty': { teks: 'harga belum punya nama', tone: 'warn' },
  diskon: { teks: 'diskon', tone: 'new' },
  lain: { teks: 'bukan barang / kepala nota (dilewati)', tone: null },
};

// Satu baris di layar foto: potongan gambar + status pasangan + pilihan abaikan / gabung.
// Teks hasil bacaan disembunyikan (tetap dipakai untuk menyusun tabel); koreksinya ada di bagian lipat.
const BarisFoto = memo(function BarisFoto({ h, hi, i, st, bisaGabung, ubahGt }: {
  h: Halaman; hi: number; i: number; st?: StatusBaris; bisaGabung: boolean; ubahGt: (hi: number, i: number, u: Partial<{ text: string; abaikan: boolean; gabung: boolean }>) => void;
}) {
  const g = h.gt[i];
  const l = (h.ocr as NonNullable<Halaman['ocr']>).lines[i];
  const info = !g.abaikan && st ? LABEL_STATUS[st.jenis] : null;
  const yatim = st?.jenis === 'yatim-nama' || st?.jenis === 'yatim-qty';
  return (
    <li className={cn('flex flex-col gap-1 rounded-xl border border-[var(--border)] p-2', g.abaikan && 'opacity-50', yatim && !g.abaikan && 'border-[var(--warning)] bg-[var(--warning)]/20')}>
      <Potongan h={h} i={i} />
      <div className="flex flex-wrap items-center gap-1 text-xs">
        {g.abaikan ? <Chip tone="bad">diabaikan</Chip> : info ? (info.tone ? <Chip tone={info.tone}>{info.teks}</Chip> : <span className="text-[var(--muted)]">{info.teks}</span>) : null}
        {g.gabung && !g.abaikan ? <Chip tone="new">digabung ke baris di atas</Chip> : null}
        {g.dup ? <Chip tone="warn">sama dengan foto sebelumnya</Chip> : null}
        <span className="ml-auto flex gap-1">
          {!g.abaikan && bisaGabung && (yatim || g.gabung) ? (
            <Button size="sm" variant="outline" onClick={() => ubahGt(hi, i, { gabung: !g.gabung })}>{g.gabung ? 'Lepas gabungan' : 'Gabung ke atas'}</Button>
          ) : null}
          <Button size="sm" variant={g.abaikan ? 'default' : 'outline'} aria-pressed={g.abaikan} onClick={() => ubahGt(hi, i, { abaikan: !g.abaikan })}>{g.abaikan ? 'Pakai lagi' : 'Abaikan'}</Button>
        </span>
      </div>
      <details className="text-xs text-[var(--muted)]">
        <summary className="cursor-pointer">Teks bacaan (yakin {l.conf}%)</summary>
        <input
          value={g.text}
          onChange={(e) => ubahGt(hi, i, { text: e.target.value })}
          aria-label={`Teks foto ${hi + 1} baris ${i + 1}`}
          className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--card)] px-2 font-mono text-sm text-[var(--foreground)]"
        />
        <span className="mt-1 block">OCR asli: {l.text}</span>
      </details>
    </li>
  );
});

// Status OCR diperbarui setiap persen kemajuan: dipisah supaya hanya baris ini yang ter-render ulang
function StatusOcr() {
  const ocrStatus = useNota((s) => s.ocrStatus);
  return ocrStatus ? <p role="status" className="rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-sm">{ocrStatus}</p> : null;
}

export default function Catat() {
  const { halaman, manual, prosesFoto, resetFoto, ubahGt, setManual, bukaBaru, bukaKosong } = useNota(useShallow((s) => ({
    halaman: s.halaman, manual: s.manual, prosesFoto: s.prosesFoto, resetFoto: s.resetFoto, ubahGt: s.ubahGt,
    setManual: s.setManual, bukaBaru: s.bukaBaru, bukaKosong: s.bukaKosong,
  })));
  const alias = useKulak((s) => s.db.alias);
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const galeri = useRef<HTMLInputElement>(null);
  const kamera = useRef<HTMLInputElement>(null);
  const lanjutan = useRef(false);
  const [drag, setDrag] = useState(false);
  const [contohBuka, setContohBuka] = useState(false);
  const [contoh, setContoh] = useState<Contoh[] | null>(null);
  const ocrMode = adaOcrDi(halaman);
  const [hanyaCek, setHanyaCek] = useState(false);
  // status pasangan nama ↔ harga per baris, dihitung ulang hanya saat baris berubah
  const pasangan = useMemo(() => pasanganFoto(halaman), [halaman]);
  const ringkas = useMemo(() => {
    let pasang = 0; let yatim = 0;
    halaman.forEach((h, hi) => h.gt.forEach((g, i) => {
      if (g.abaikan) return;
      const j = pasangan.get(`${hi}:${i}`)?.jenis;
      if (j === 'satu' || j === 'nama') pasang++;
      else if (j === 'yatim-nama' || j === 'yatim-qty') yatim++;
    }));
    return { pasang, yatim };
  }, [halaman, pasangan]);

  // dibuka dari menu "Coba contoh nota"
  useEffect(() => {
    let buka = params.get('contoh') === '1';
    try { if (localStorage.getItem('kulak-buka-contoh') === '1') { localStorage.removeItem('kulak-buka-contoh'); buka = true; } } catch { /* abaikan */ }
    if (buka) { setContohBuka(true); setParams({}, { replace: true }); }
  }, [params, setParams]);
  useEffect(() => {
    if (!contohBuka || contoh) return;
    fetch('/samples/index.json').then((r) => r.json()).then(setContoh).catch(() => setContoh([]));
  }, [contohBuka, contoh]);

  const pilih = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const lanjut = lanjutan.current && halaman.length > 0;
    lanjutan.current = false;
    void prosesFoto(file, lanjut);
  };
  const buka = (el: HTMLInputElement | null, lanjut: boolean) => { lanjutan.current = lanjut; el?.click(); };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    const file = e.dataTransfer.files?.[0];
    if (file?.type.startsWith('image/')) void prosesFoto(file, halaman.length > 0);
  };
  async function pakaiContoh(c: Contoh) {
    setContohBuka(false);
    // contoh bisa terdiri dari beberapa foto (nota panjang): foto berikutnya diproses sebagai lanjutan
    for (const [i, nama] of (c.files ?? [c.file]).entries()) {
      const blob = await (await fetch(`/samples/${nama}`)).blob();
      await prosesFoto(new File([blob], nama, { type: blob.type || 'image/jpeg' }), i > 0);
    }
  }

  return (
    <PageLayout title="Foto nota belanja" bantuan="input">
      <input ref={galeri} type="file" accept="image/*" hidden onChange={pilih} />
      <input ref={kamera} type="file" accept="image/*" capture="environment" hidden onChange={pilih} />

      {!halaman.length ? (
        <div
          onDragEnter={(e) => { e.preventDefault(); setDrag(true); }}
          onDragOver={(e) => e.preventDefault()}
          onDragLeave={() => setDrag(false)}
          onDrop={onDrop}
          className={cn('flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-[var(--border)] bg-[var(--card)] p-6 text-center', drag && 'border-[var(--accent)] bg-[var(--accent-soft)]')}
        >
          <Camera className="size-10 text-[var(--accent)]" />
          <p className="text-sm text-[var(--muted)]">Potret nota, atau pilih gambar dari galeri. Di komputer, seret foto ke sini.</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => buka(kamera.current, false)}><Camera className="size-4" /> Ambil foto</Button>
            <Button variant="outline" onClick={() => buka(galeri.current, false)}><ImagePlus className="size-4" /> Pilih gambar</Button>
          </div>
        </div>
      ) : (
        <Card
          title={halaman.length > 1 ? `${halaman.length} foto` : 'Foto nota'}
          actions={<Button size="sm" variant="ghost" onClick={() => void resetFoto()}><RotateCcw className="size-4" /> Ulang</Button>}
        >
          <div className="flex gap-2 overflow-x-auto">
            {halaman.map((h, i) => (
              <figure key={h.foto.id} className="shrink-0">
                <img src={h.foto.url} alt={`Foto ${i + 1}`} className="h-40 rounded-xl border border-[var(--border)] object-contain" />
                {halaman.length > 1 ? <figcaption className="text-center text-xs text-[var(--muted)]">Foto {i + 1}</figcaption> : null}
              </figure>
            ))}
          </div>
          {halaman.length < MAKS_FOTO ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="w-full text-xs text-[var(--muted)]">Nota panjang? Tambahkan foto lanjutan (maks {MAKS_FOTO}). Baris yang sama dengan foto sebelumnya dilewati otomatis.</span>
              <Button size="sm" variant="outline" onClick={() => buka(kamera.current, true)}><Camera className="size-4" /> + Foto lanjutan</Button>
              <Button size="sm" variant="outline" onClick={() => buka(galeri.current, true)}><ImagePlus className="size-4" /> + Dari galeri</Button>
            </div>
          ) : null}
        </Card>
      )}

      <StatusOcr />

      {ocrMode ? (
        <Card title="Cek setiap baris">
          <p className="mb-2 text-xs text-[var(--muted)]">Cocokkan potongan gambar dengan nota. Tekan <b>Abaikan</b> untuk baris yang bukan barang. Isi nama, qty, dan harga dibetulkan di langkah berikutnya (tabel nota); teks hasil bacaan tetap dipakai dan bisa dilihat di lipatan "Teks bacaan".</p>
          <p role="status" className="mb-2 rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-sm">
            {ringkas.pasang} pasang/barang lengkap
            {ringkas.yatim ? <> · <b>{ringkas.yatim} baris belum berpasangan</b> (tetap masuk tabel, bertanda merah)</> : null}
          </p>
          {ringkas.yatim ? (
            <label className="mb-2 flex items-center gap-2 text-xs"><input type="checkbox" checked={hanyaCek} onChange={(e) => setHanyaCek(e.target.checked)} /> Tampilkan hanya yang perlu dicek</label>
          ) : null}
          <ol className="flex flex-col gap-3">
            {halaman.map((h, hi) => h.ocr ? [
              halaman.length > 1 ? <li key={`j${hi}`} className="text-xs font-semibold uppercase text-[var(--muted)]">Foto {hi + 1}</li> : null,
              ...h.ocr.lines.map((_, i) => {
                const st = pasangan.get(`${hi}:${i}`);
                const yatim = st?.jenis === 'yatim-nama' || st?.jenis === 'yatim-qty';
                if (hanyaCek && !yatim && !h.gt[i].gabung) return null;
                return <BarisFoto key={`${hi}:${i}`} h={h} hi={hi} i={i} st={st} bisaGabung={i > 0 || hi > 0} ubahGt={ubahGt} />;
              }),
            ] : null)}
          </ol>
        </Card>
      ) : (
        <Card title="Atau ketik teks nota">
          <textarea
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            rows={6}
            placeholder={'Indomie Goreng 40 x 3.100\nAqua 600ml 24 @2500'}
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] p-2 font-mono text-sm"
          />
        </Card>
      )}

      <div className="flex flex-wrap gap-2">
        <Button onClick={() => { bukaBaru(alias); nav('/nota'); }} disabled={!ocrMode && !manual.trim()}>Lanjut ke nota</Button>
        <Button variant="outline" onClick={() => { bukaKosong(); nav('/nota'); }}>Isi tabel kosong</Button>
      </div>

      <Dialog open={contohBuka} onOpenChange={setContohBuka} title="Coba contoh nota">
        <IsiBantuan id="contoh" />
        <div className="grid grid-cols-2 gap-2">
          {contoh === null ? <p className="text-sm text-[var(--muted)]">Memuat…</p> : null}
          {contoh?.length === 0 ? <p className="text-sm text-[var(--muted)]">Contoh nota tidak bisa dimuat (offline?).</p> : null}
          {contoh?.map((c) => (
            <button key={c.file} type="button" onClick={() => void pakaiContoh(c)} className="flex flex-col gap-1 rounded-xl border border-[var(--border)] p-2 text-left hover:bg-[var(--border)]/50">
              <img src={`/samples/${c.file}`} alt="" loading="lazy" className="h-24 w-full rounded object-cover" />
              <strong className="text-sm">{c.judul}</strong>
              <small className="text-xs text-[var(--muted)]">{c.ket}</small>
            </button>
          ))}
        </div>
      </Dialog>
    </PageLayout>
  );
}
