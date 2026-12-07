// Nota yang sedang diinput: foto (bisa beberapa untuk nota panjang) + OCR per baris + tabel editable.
// Dipindah dari app.js versi lama. Disimpan di memori (Zustand) supaya tidak hilang saat pindah halaman.
import { create } from 'zustand';
import { barisTumpangTindih, confBarisPakai, detectTotal, rowsFromLines, rowsFromLinesDetail } from '@/legacy/core.js';
import type { BarisNota, StatusBarisNota } from '@/legacy/core.js';
import { fotoDel, fotoPut, siapkanFoto } from '@/lib/idb';
import { hariIni, idBaru } from '@/lib/utils';
import type { Pembelian, Toko } from '@/lib/store';
import { fotoDari } from '@/lib/store';

export const OCR_ENGINE = 'tesseract.js@5.1.1';
export const OCR_LANG = 'ind+eng';
export const MAKS_FOTO = 5;

export type BarisOcr = { text: string; conf: number; bbox: [number, number, number, number] };
export type Halaman = {
  foto: { id: string; url: string; width: number; height: number; bitmap: ImageBitmap | null; blob: Blob };
  ocr: { width: number; height: number; text: string; lines: BarisOcr[] } | null;
  gt: { text: string; abaikan: boolean; dup?: boolean; gabung?: boolean }[];
};
/** Baris tabel nota (angka masih teks). Bentuknya sama dengan hasil parser rowsFromLines. */
export type Row = BarisNota;
export type Editor = {
  mode: 'baru' | 'edit'; recId: number | null; rows: Row[]; supplier: string; tanggal: string; toko: Toko;
  totalNota: string; alasan: string; fotoUrls?: string[];
};

export const barisKosong = (): Row => ({ teks: '', nama: '', qty: '', harga: '' });

type State = {
  halaman: Halaman[];
  ocrStatus: string;
  manual: string; // teks nota diketik manual (tanpa foto / OCR gagal)
  editor: Editor | null;
  prosesFoto: (file: Blob, lanjutan: boolean) => Promise<void>;
  resetFoto: (hapusDariHp?: boolean) => Promise<void>;
  ubahGt: (hi: number, i: number, ubah: Partial<{ text: string; abaikan: boolean; gabung: boolean }>) => void;
  setManual: (t: string) => void;
  notaLines: () => string[];
  dataFoto: () => { fotoIds: string[]; ocr: unknown; ocrGt: unknown };
  bukaBaru: (alias: Record<string, string>) => void;
  bukaKosong: () => void;
  bukaEdit: (rec: Pembelian) => void;
  setEditor: (e: Partial<Editor>) => void;
  setRow: (i: number, r: Partial<Row>, hapusPeringatan?: boolean) => void;
  tambahRow: () => void;
  hapusRow: (i: number) => void;
  selesai: () => void;
};

const adaOcr = (h: Halaman[]) => h.some((x) => x.ocr && x.ocr.lines.length);

// Baris yang dipakai untuk membangun tabel: tidak diabaikan, dan baris bertanda "gabung" disambung ke baris di atasnya.
// ref = baris foto yang membentuknya (satu atau dua), untuk menampilkan status pasangan di layar foto.
// conf = keyakinan OCR terendah dari baris pembentuknya (100 bila teksnya sudah dibetulkan pengguna).
export type BarisPakai = { teks: string; ref: { hi: number; i: number }[]; conf: number | null };
export function barisPakai(halaman: Halaman[]): BarisPakai[] {
  const out: BarisPakai[] = [];
  halaman.forEach((h, hi) => {
    if (!h.ocr) return;
    h.gt.forEach((g, i) => {
      if (g.abaikan) return;
      const prev = out.at(-1);
      if (g.gabung && prev) { prev.teks = `${prev.teks} ${g.text}`.trim(); prev.ref.push({ hi, i }); } else out.push({ teks: g.text, ref: [{ hi, i }], conf: null });
    });
  });
  for (const b of out) {
    b.conf = confBarisPakai(b.ref.map(({ hi, i }) => {
      const l = halaman[hi].ocr!.lines[i];
      return { teks: halaman[hi].gt[i].text, asli: l?.text ?? '', conf: l?.conf ?? 0 };
    }));
  }
  return out;
}

export type StatusBaris = StatusBarisNota;
// Status pasangan per baris foto: kunci "hi:i". Dibangun dari parser yang sama dengan tabel nota.
export function pasanganFoto(halaman: Halaman[]): Map<string, StatusBaris> {
  const pakai = barisPakai(halaman);
  const { status } = rowsFromLinesDetail(pakai.map((b) => b.teks), {}, { yatim: true });
  const peta = new Map<string, StatusBaris>();
  status.forEach((st, k) => {
    if (!st) return;
    for (const r of pakai[k].ref) peta.set(`${r.hi}:${r.i}`, st);
  });
  return peta;
}


export const useNota = create<State>((set, get) => ({
  halaman: [],
  ocrStatus: '',
  manual: '',
  editor: null,

  resetFoto: async (hapusDariHp = true) => {
    for (const h of get().halaman) {
      if (hapusDariHp) await fotoDel(h.foto.id).catch(() => {});
      URL.revokeObjectURL(h.foto.url);
      h.foto.bitmap?.close?.();
    }
    set({ halaman: [], ocrStatus: '' });
  },

  // Proses satu foto: simpan di HP, OCR, lalu tampilkan barisnya. lanjutan = tambahkan ke foto sebelumnya.
  prosesFoto: async (file, lanjutan) => {
    if (!lanjutan) await get().resetFoto();
    if (get().halaman.length >= MAKS_FOTO) return set({ ocrStatus: `Maksimal ${MAKS_FOTO} foto per nota.` });
    const no = get().halaman.length + 1;
    set({ ocrStatus: `Memproses foto ${no}…` });
    let hal: Halaman;
    try {
      const img = await siapkanFoto(file);
      const id = idBaru();
      await fotoPut(id, img.blob);
      hal = { foto: { id, url: URL.createObjectURL(img.blob), width: img.width, height: img.height, bitmap: await createImageBitmap(img.blob), blob: img.blob }, ocr: null, gt: [] };
      set({ halaman: [...get().halaman, hal] });
    } catch (err) {
      return set({ ocrStatus: `Foto ${no} tidak bisa diproses: ${(err as Error).message}` });
    }
    set({ ocrStatus: `Membaca foto ${no}… (pertama kali bisa lama, mesin OCR diunduh sekali)` });
    try {
      // mesin OCR dimuat saat dibutuhkan saja, supaya aplikasi cepat terbuka
      // perapian foto juga dimuat di sini saja, jadi tidak ikut bundle awal (Beranda/Stok memakai useNota)
      const [{ default: Tesseract }, { BATAS_YAKIN, rataYakin, rapikanFoto }] = await Promise.all([import('tesseract.js'), import('@/lib/pra-ocr.js')]);
      // baca satu gambar; skala = ukuran gambar ÷ ukuran foto (bbox dikembalikan ke ukuran foto)
      const baca = async (gambar: Blob, skala: number, label: string) => {
        const { data } = await Tesseract.recognize(gambar, OCR_LANG, {
          logger: (m) => {
            if (m.status === 'recognizing text') set({ ocrStatus: `${label}… ${Math.round(m.progress * 100)}%` });
          },
        });
        const lines: BarisOcr[] = (data.lines ?? [])
          .map((l) => ({
            text: l.text.replace(/\s+/g, ' ').trim(),
            conf: Math.round(l.confidence ?? 0),
            bbox: [l.bbox.x0, l.bbox.y0, l.bbox.x1, l.bbox.y1].map((v) => Math.round(v / skala)) as BarisOcr['bbox'],
          }))
          .filter((l) => l.text);
        return { text: data.text, lines };
      };
      let data = await baca(hal.foto.blob, 1, `Membaca foto ${no}`);
      // foto redup / berbintik: keyakinan rendah → rapikan gambar di HP lalu baca ulang, pakai yang lebih yakin
      let dirapikan = false;
      if (rataYakin(data.lines) < BATAS_YAKIN) {
        try {
          set({ ocrStatus: `Foto ${no} kurang jelas, merapikan gambar lalu membaca ulang…` });
          const rapi = await rapikanFoto(hal.foto.blob);
          const ulang = await baca(rapi.blob, rapi.skala, `Membaca ulang foto ${no}`);
          if (rataYakin(ulang.lines) > rataYakin(data.lines)) { data = ulang; dirapikan = true; }
        } catch { /* tetap pakai hasil pertama */ }
      }
      const lines = data.lines;
      const halaman = get().halaman;
      const idx = halaman.indexOf(hal);
      const baru: Halaman = { ...hal, ocr: { width: hal.foto.width, height: hal.foto.height, text: data.text, lines }, gt: lines.map((l) => ({ text: l.text, abaikan: false })) };
      // baris di awal foto lanjutan yang sama dengan akhir foto sebelumnya: tandai abaikan
      let dup = 0;
      const sebelumnya = halaman.slice(0, idx).reverse().find((h) => h.ocr);
      if (sebelumnya) {
        dup = barisTumpangTindih(sebelumnya.gt.filter((g) => !g.abaikan).map((g) => g.text), baru.gt.map((g) => g.text));
        for (let i = 0; i < dup; i++) baru.gt[i] = { ...baru.gt[i], abaikan: true, dup: true };
      }
      set({
        halaman: halaman.map((h) => (h === hal ? baru : h)),
        ocrStatus: lines.length
          ? `Foto ${no}: terbaca ${lines.length} baris${dirapikan ? ' (gambar dirapikan dulu karena kurang jelas)' : ''}${dup ? `, ${dup} baris sama dengan foto sebelumnya dilewati` : ''}. Cocokkan setiap baris dengan potongan gambarnya.`
          : `Foto ${no}: tidak ada teks terbaca. Ketik teks nota di bawah.`,
      });
    } catch (err) {
      set({ ocrStatus: `OCR foto ${no} gagal: ${(err as Error).message}. Ketik teks nota di bawah, atau isi langsung di tabel.` });
    }
  },

  ubahGt: (hi, i, ubah) => set({
    halaman: get().halaman.map((h, x) => (x !== hi ? h : { ...h, gt: h.gt.map((g, y) => (y === i ? { ...g, ...ubah } : g)) })),
  }),
  setManual: (manual) => set({ manual }),

  // Teks nota untuk membangun tabel: semua foto berurutan, atau teks manual
  notaLines: () => {
    const { halaman, manual } = get();
    if (adaOcr(halaman)) return barisPakai(halaman).map((b) => b.teks);
    return manual.split(/\r?\n/);
  },

  // Data foto untuk dikirim: id foto, OCR per halaman (dengan nomor fotonya) dan koreksinya (dataset OCR)
  dataFoto: () => {
    const { halaman } = get();
    const pakai = halaman.map((h, i) => ({ h, i })).filter(({ h }) => h.ocr && h.ocr.lines.length);
    return {
      fotoIds: halaman.map((h) => h.foto.id),
      ocr: pakai.length ? { engine: OCR_ENGINE, lang: OCR_LANG, halaman: pakai.map(({ h, i }) => ({ foto: i, ...h.ocr })) } : null,
      ocrGt: pakai.length ? pakai.map(({ h }) => h.gt.map(({ text, abaikan, gabung }) => ({ text, abaikan, ...(gabung ? { gabung } : {}) }))) : null,
    };
  },

  bukaBaru: (alias) => {
    const lines = get().notaLines();
    const dariFoto = adaOcr(get().halaman);
    // dari foto: baris yatim (nama tanpa harga, harga tanpa nama) tetap masuk tabel bertanda merah, dibetulkan di sana;
    // keyakinan OCR ikut dibawa supaya baris yang kurang yakin ditandai "perlu dicek"
    const conf = dariFoto ? barisPakai(get().halaman).map((b) => b.conf) : undefined;
    // angka hasil bacaan disimpan (asli) supaya koreksi pengguna bisa dipelajari per supplier saat disimpan
    const rows = rowsFromLines(lines, alias, { yatim: dariFoto, conf }).map((r) => (dariFoto ? { ...r, asli: { qty: r.qty, harga: r.harga } } : r));
    const total = detectTotal(lines);
    set({ editor: { mode: 'baru', recId: null, rows: rows.length ? rows : [barisKosong()], supplier: '', tanggal: hariIni(), toko: 'A', totalNota: total ? String(total) : '', alasan: '' } });
  },
  bukaKosong: () => set({ editor: { mode: 'baru', recId: null, rows: [barisKosong(), barisKosong(), barisKosong()], supplier: '', tanggal: hariIni(), toko: 'A', totalNota: '', alasan: '' } }),
  bukaEdit: (rec) => set({
    editor: {
      mode: 'edit', recId: rec.id,
      rows: rec.items.map((it) => ({ teks: it.teks ?? it.nama, nama: it.nama, qty: String(it.qty), harga: String(it.harga) })),
      supplier: rec.supplier, tanggal: rec.tanggal, toko: rec.tokoSimpan,
      totalNota: rec.totalNota == null ? '' : String(rec.totalNota), alasan: '', fotoUrls: fotoDari(rec),
    },
  }),
  setEditor: (e) => set({ editor: { ...get().editor!, ...e } }),
  setRow: (i, r, hapusPeringatan) => {
    const ed = get().editor!;
    set({ editor: { ...ed, rows: ed.rows.map((row, x) => {
      if (x !== i) return row;
      const n = { ...row, ...r };
      if (hapusPeringatan) { delete n.peringatan; delete n.saranHarga; delete n.saranQty; }
      // pengguna mengubah nama/qty/harga (atau menekan "Sudah benar"): baris dianggap sudah dicek
      if ('nama' in r || 'qty' in r || 'harga' in r || ('conf' in r && r.conf == null)) delete n.conf;
      return n;
    }) } });
  },
  tambahRow: () => { const ed = get().editor!; set({ editor: { ...ed, rows: [...ed.rows, barisKosong()] } }); },
  hapusRow: (i) => { const ed = get().editor!; set({ editor: { ...ed, rows: ed.rows.filter((_, x) => x !== i) } }); },

  // setelah disimpan: foto tetap di IndexedDB sampai terkirim, jadi tidak dihapus dari HP
  selesai: () => {
    const wasBaru = get().editor?.mode === 'baru';
    if (wasBaru) {
      for (const h of get().halaman) { URL.revokeObjectURL(h.foto.url); h.foto.bitmap?.close?.(); }
      set({ halaman: [], manual: '', ocrStatus: '' });
    }
    set({ editor: null });
  },
}));

export const adaOcrDi = adaOcr;
