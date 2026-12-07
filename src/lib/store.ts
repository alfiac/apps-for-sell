// Data aplikasi di HP (offline-first), dipindah dari app.js versi lama ke store Zustand.
// - db: produk, stok, pembelian, opname, alias, batas, harga + outbox (antrean ke server)
// - setiap aksi mengubah db lokal dulu, masuk antrean, lalu sinkron (sync.js lama) bila online
import { create } from 'zustand';
import {
  emptyDb, ensureStok, normKey, applyPurchase, applyEdit, applyOpname, applyPindah, applyKeluar, applyBatal,
  buildPayload, buildEditPayload, buildOpnamePayload, buildPindahPayload, buildKeluarPayload, buildBatasPayload, buildBatalPayload,
  pelajariKoreksi,
} from '@/legacy/core.js';
import type { KoreksiAngka, PetaKoreksi } from '@/legacy/core.js';
import { syncNow } from '@/legacy/sync.js';
import { fotoDel, fotoGet } from '@/lib/idb';
import { getToken, kunciData, modeHeaders } from '@/lib/api';
import { hariIni, idBaru } from '@/lib/utils';
import { salinDb } from '@/lib/salin-db.js';

export type Toko = 'A' | 'B';
export type Sebab = 'rusak' | 'hilang' | 'lainnya';
export type Item = { produkId?: number; nama: string; teks?: string; qty: number; harga: number };
export type Pembelian = {
  id: number; clientId: string | null; tanggal: string; supplier: string; tokoSimpan: Toko; total: number;
  totalNota: number | null; fotoUrls?: string[]; fotoUrl?: string | null; revisi?: number; lokal?: boolean; items: Item[];
};
export type Produk = { id: number; nama: string; key: string; aktif?: boolean };
export type Outbox = Record<string, unknown> & { type?: string; clientId: string; error?: string };
export type Db = {
  produk: Record<number, Produk>;
  stok: Record<number, { A: number; B: number }>;
  pembelian: Pembelian[];
  opname: { nama: string; tokoKode: Toko; sebelum: number; sesudah: number; alasan: string; waktu?: string }[];
  alias: Record<string, string>;
  /** koreksi angka OCR per supplier (kunci = normKey nama supplier) */
  koreksi: PetaKoreksi;
  batas: Record<number, { A: number | null; B: number | null }>;
  harga: Record<number, { terakhir: number | null; rata: number | null }>;
  supplier: string[];
  outbox: Outbox[];
  nextId: number;
};
export type StatusSync = { state: 'ok' | 'busy' | 'warn' | 'error' | 'offline'; text: string };
export type InputNota = { tanggal: string; supplier: string; tokoSimpan: Toko; items: Item[] };
export type DataFoto = { fotoIds: string[]; ocr: unknown; ocrGt: unknown };

const STORAGE_KEY = () => kunciData('kulak-db-v1');

function muat(): Db {
  try {
    const raw = localStorage.getItem(STORAGE_KEY());
    const db = raw ? JSON.parse(raw) : emptyDb();
    for (const pid of Object.keys(db.produk ?? {})) ensureStok(db, pid);
    db.outbox ??= [];
    db.opname ??= [];
    db.alias ??= {};
    db.koreksi ??= {};
    db.batas ??= {};
    db.harga ??= {};
    db.supplier ??= [];
    return db;
  } catch {
    return { ...emptyDb(), outbox: [], opname: [], alias: {}, koreksi: {}, batas: {}, harga: {}, supplier: [] } as Db;
  }
}

type State = {
  db: Db;
  versi: number; // naik setiap db berubah, supaya komponen ter-render ulang
  status: StatusSync;
  syncing: boolean;
  simpan: () => void;
  runSync: () => Promise<void>;
  setStatus: (s: StatusSync) => void;
  simpanPembelian: (input: InputNota, opts: { totalNota: number | null; rawText: string; koreksi?: KoreksiAngka[] } & DataFoto) => Pembelian;
  simpanEdit: (rec: Pembelian, input: InputNota, alasan: string, totalNota: number | null) => void;
  batalkan: (rec: Pembelian, alasan: string) => Promise<void>;
  opname: (produkId: number, toko: Toko, qtyBaru: number, alasan: string) => void;
  pindah: (produkId: number, dari: Toko, qty: number, alasan: string) => void;
  keluar: (produkId: number, toko: Toko, qty: number, sebab: Sebab, alasan: string) => void;
  setBatas: (produkId: number, minA: number | null, minB: number | null) => void;
  kosongkanLokal: () => void;
};

let syncLagi = false;

export const useKulak = create<State>((set, get) => {
  // mutasi db lalu simpan ke localStorage
  const ubah = (fn: (db: Db) => void) => {
    const db = get().db;
    fn(db);
    // referensi baru supaya semua pemilih (s.db, s.db.pembelian, ...) ikut ter-render ulang
    set({ db: salinDb(db), versi: get().versi + 1 });
    get().simpan();
  };
  const learnAlias = (db: Db, items: Item[]) => {
    for (const it of items) {
      const k = normKey(it.teks ?? '');
      if (k && k !== normKey(it.nama)) db.alias[k] = it.nama;
    }
  };
  const antreanPembelian = (db: Db, rec: Pembelian) =>
    db.outbox.find((o) => (o.type ?? 'pembelian') === 'pembelian' && o.clientId === rec.clientId);
  const baruTerkirim = (db: Db, rec: Pembelian) => rec.lokal && !antreanPembelian(db, rec);

  return {
    db: muat(),
    versi: 0,
    status: { state: 'busy', text: 'Memuat…' },
    syncing: false,
    simpan: () => {
      try {
        localStorage.setItem(STORAGE_KEY(), JSON.stringify(get().db));
      } catch (e) {
        set({ status: { state: 'error', text: `Gagal menyimpan ke perangkat: ${(e as Error).message}` } });
      }
    },
    setStatus: (status) => set({ status }),

    // Bila sinkron diminta saat sinkron lain berjalan, jalankan sekali lagi setelahnya (sama dengan versi lama)
    runSync: async () => {
      if (get().syncing) { syncLagi = true; return; }
      set({ syncing: true });
      try {
        do {
          syncLagi = false;
          set({ status: { state: 'busy', text: 'Menyinkronkan…' } });
          await syncNow({
            getDb: () => get().db,
            setDb: (next: Db) => set({
              db: { ...next, alias: { ...get().db.alias, ...(next.alias ?? {}) }, koreksi: { ...get().db.koreksi, ...(next.koreksi ?? {}) } },
              versi: get().versi + 1,
            }),
            saveDb: () => get().simpan(),
            fotoGet,
            fotoDel,
            token: getToken(),
            extraHeaders: modeHeaders(),
            onStatus: (state: StatusSync['state'], text: string) => set({ status: { state, text } }),
          });
        } while (syncLagi);
      } finally {
        // sync.js mengubah antrean di tempat (item terkirim dihapus): buat referensi baru supaya tampilan ikut berubah
        set({ syncing: false, db: salinDb(get().db), versi: get().versi + 1 });
      }
    },

    simpanPembelian: (input, { totalNota, rawText, fotoIds, ocr, ocrGt, koreksi }) => {
      let rec!: Pembelian;
      ubah((db) => {
        const clientId = idBaru();
        rec = applyPurchase(db, input) as Pembelian;
        rec.items.forEach((it, i) => { it.teks = input.items[i].teks; });
        Object.assign(rec, { clientId, lokal: true, totalNota });
        db.outbox.push(buildPayload({ ...input, clientId, totalNota, rawText, fotoIds, ocr, ocrGt, koreksi }));
        learnAlias(db, input.items);
        // koreksi angka langsung dipakai di HP ini, sebelum sinkron (server menghitung ulang dari antrean)
        pelajariKoreksi(db.koreksi, normKey(input.supplier), koreksi);
      });
      set({ status: { state: 'busy', text: `Tersimpan di perangkat: ${rec.items.length} item ke Toko ${rec.tokoSimpan}.` } });
      void get().runSync();
      return rec;
    },

    simpanEdit: (rec, input, alasan, totalNota) => {
      const db = get().db;
      if (baruTerkirim(db, rec)) {
        void get().runSync();
        throw new Error('Pembelian ini baru saja terkirim. Tunggu sinkron selesai, lalu edit lagi.');
      }
      ubah((db) => {
        const queued = antreanPembelian(db, rec);
        applyEdit(db, rec, input);
        rec.items.forEach((it, i) => { it.teks = input.items[i].teks; });
        rec.totalNota = totalNota;
        if (queued) {
          // belum sampai server: cukup ubah isi antrean (OCR dan foto tetap)
          const q = queued as Record<string, unknown>;
          const fotoIds = (q.fotoIds as string[]) ?? (q.fotoId ? [q.fotoId as string] : []);
          const fotoUrls = (q.fotoUrls as string[]) ?? (q.fotoUrl ? [q.fotoUrl as string] : []);
          const koreksi = q.koreksi as KoreksiAngka[] | undefined;
          Object.assign(queued, buildPayload({ ...input, clientId: queued.clientId, rawText: q.rawText, fotoIds, totalNota, ocr: q.ocr, ocrGt: q.ocrGt, koreksi }), { fotoUrls });
        } else {
          db.outbox.push(buildEditPayload({ ...input, clientId: idBaru(), pembelianId: rec.id, alasan, totalNota }));
        }
        learnAlias(db, input.items);
      });
      set({ status: { state: 'busy', text: 'Perubahan tersimpan di perangkat.' } });
      void get().runSync();
    },

    batalkan: async (rec, alasan) => {
      const db = get().db;
      if (baruTerkirim(db, rec)) {
        void get().runSync();
        throw new Error('Pembelian ini baru saja terkirim. Tunggu sinkron selesai, lalu batalkan lagi.');
      }
      const queued = antreanPembelian(db, rec);
      ubah((db) => {
        applyBatal(db, rec);
        if (queued) db.outbox = db.outbox.filter((o) => o !== queued && !(o.type === 'foto' && o.clientId === rec.clientId));
        else db.outbox.push(buildBatalPayload({ clientId: idBaru(), pembelianId: rec.id, alasan }));
      });
      // belum sampai server: foto di HP ikut dibuang
      if (queued) {
        const q = queued as Record<string, unknown>;
        for (const id of (q.fotoIds as string[]) ?? (q.fotoId ? [q.fotoId as string] : [])) await fotoDel(id).catch(() => {});
      }
      set({ status: { state: 'busy', text: `Pembelian ${rec.tanggal} dibatalkan, stok Toko ${rec.tokoSimpan} dikembalikan.` } });
      void get().runSync();
    },

    opname: (produkId, toko, qtyBaru, alasan) => {
      ubah((db) => {
        const p = db.produk[produkId];
        const r = applyOpname(db, produkId, toko, qtyBaru);
        db.opname.unshift({ nama: p.nama, tokoKode: toko, sebelum: r.sebelum, sesudah: r.sesudah, alasan, waktu: 'baru saja' });
        db.outbox.push(buildOpnamePayload({ clientId: idBaru(), nama: p.nama, tokoKode: toko, qtyBaru, alasan }));
      });
      void get().runSync();
    },

    pindah: (produkId, dari, qty, alasan) => {
      const ke: Toko = dari === 'A' ? 'B' : 'A';
      ubah((db) => {
        const p = db.produk[produkId];
        applyPindah(db, produkId, dari, ke, qty);
        db.outbox.push(buildPindahPayload({ clientId: idBaru(), nama: p.nama, dari, ke, qty, alasan }));
      });
      void get().runSync();
    },

    keluar: (produkId, toko, qty, sebab, alasan) => {
      ubah((db) => {
        const p = db.produk[produkId];
        applyKeluar(db, produkId, toko, qty);
        db.outbox.push(buildKeluarPayload({ clientId: idBaru(), nama: p.nama, tokoKode: toko, qty, sebab, alasan }));
      });
      void get().runSync();
    },

    setBatas: (produkId, minA, minB) => {
      ubah((db) => {
        db.batas[produkId] = { A: minA, B: minB };
        db.outbox.push(buildBatasPayload({ clientId: idBaru(), nama: db.produk[produkId].nama, minA, minB }));
      });
      void get().runSync();
    },

    // database simulasi dikosongkan dari Master: data lokal simulasi ikut dikosongkan
    kosongkanLokal: () => {
      set({ db: { ...emptyDb(), outbox: [], opname: [], alias: {}, koreksi: {}, batas: {}, harga: {}, supplier: [] } as Db, versi: get().versi + 1 });
      get().simpan();
      void get().runSync();
    },
  };
});

// Hook bantu
export const produkAktif = (db: Db) => Object.values(db.produk).filter((p) => p.aktif !== false);
export const fotoDari = (rec: Pembelian) => (rec.fotoUrls?.length ? rec.fotoUrls : rec.fotoUrl ? [rec.fotoUrl] : []);
export const stokDari = (db: Db, id: number) => ensureStok(db, id);
export { hariIni };
