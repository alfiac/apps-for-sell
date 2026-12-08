// Data aplikasi di HP (offline-first), dipindah dari app.js versi lama ke store Zustand.
// - db: produk, stok, pembelian, opname, alias, batas, harga + outbox (antrean ke server)
// - setiap aksi mengubah db lokal dulu, masuk antrean, lalu sinkron (sync.js lama) bila online
import { create } from 'zustand';
import {
  emptyDb, ensureStok, setDaftarToko, normKey, applyPurchase, applyEdit, applyOpname, applyPindah, applyKeluar, applyBatal, applyBayar, applySatuan,
  buildPayload, buildEditPayload, buildOpnamePayload, buildPindahPayload, buildKeluarPayload, buildBatasPayload, buildBatalPayload, buildBayarPayload, validateBayarPayload,
  buildSatuanPayload, validateSatuanPayload,
  type StatusBayar, type SatuanProduk,
} from '@/legacy/core.js';
import { syncNow } from '@/legacy/sync.js';
import { fotoDel, fotoGet } from '@/lib/idb';
import { getToken, kunciData, modeHeaders } from '@/lib/api';
import { hariIni, idBaru } from '@/lib/utils';
import { salinDb } from '@/lib/salin-db.js';

export type Toko = string;
export type Sebab = 'rusak' | 'hilang' | 'lainnya';
export type Alokasi = Record<string, number>;
export type Item = { produkId?: number; nama: string; teks?: string; qty: number; harga: number; alokasi?: Alokasi | null };
export type Pembelian = {
  id: number; clientId: string | null; tanggal: string; supplier: string; tokoSimpan: Toko; total: number;
  totalNota: number | null; fotoUrls?: string[]; fotoUrl?: string | null; revisi?: number; lokal?: boolean; items: Item[];
  bayar?: StatusBayar; jatuhTempo?: string | null; lunasPada?: string | null;
};
// Nota tempo belum lunas dari server (termasuk yang lebih lama dari riwayat pembelian di HP)
export type Utang = { id: number; clientId: string | null; tanggal: string; supplier: string; tokoSimpan: Toko; total: number; jatuhTempo: string | null };
export type { StatusBayar };
export type Produk = { id: number; nama: string; key: string; aktif?: boolean } & SatuanProduk;
export type Outbox = Record<string, unknown> & { type?: string; clientId: string; error?: string };
export type Db = {
  produk: Record<number, Produk>;
  stok: Record<number, Record<string, number>>;
  toko?: { kode: string; nama: string; aktif: boolean }[];
  pembelian: Pembelian[];
  opname: { nama: string; tokoKode: Toko; sebelum: number; sesudah: number; alasan: string; waktu?: string }[];
  alias: Record<string, string>;
  batas: Record<number, Record<string, number | null>>;
  harga: Record<number, { terakhir: number | null; rata: number | null }>;
  supplier: string[];
  utang?: Utang[];
  outbox: Outbox[];
  nextId: number;
};
export type StatusSync = { state: 'ok' | 'busy' | 'warn' | 'error' | 'offline'; text: string };
export type InputNota = { tanggal: string; supplier: string; tokoSimpan: Toko; items: Item[]; bayar?: StatusBayar; jatuhTempo?: string | null };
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
    db.batas ??= {};
    db.harga ??= {};
    db.supplier ??= [];
    db.utang ??= [];
    if (db.toko?.length) setDaftarToko(db.toko.filter((t: { aktif: boolean }) => t.aktif).map((t: { kode: string }) => t.kode));
    return db;
  } catch {
    return { ...emptyDb(), outbox: [], opname: [], alias: {}, batas: {}, harga: {}, supplier: [] } as Db;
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
  simpanPembelian: (input: InputNota, opts: { totalNota: number | null; rawText: string } & DataFoto) => Pembelian;
  simpanEdit: (rec: Pembelian, input: InputNota, alasan: string, totalNota: number | null) => void;
  batalkan: (rec: Pembelian, alasan: string) => Promise<void>;
  ubahBayar: (pembelianId: number, bayar: StatusBayar, jatuhTempo: string | null, catatan?: string) => void;
  opname: (produkId: number, toko: Toko, qtyBaru: number, alasan: string) => void;
  pindah: (produkId: number, dari: Toko, ke: Toko, qty: number, alasan: string) => void;
  keluar: (produkId: number, toko: Toko, qty: number, sebab: Sebab, alasan: string) => void;
  setBatas: (produkId: number, min: Record<string, number | null>) => void;
  setSatuan: (produkId: number, v: SatuanProduk) => void;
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
            setDb: (next: Db) => set({ db: { ...next, alias: { ...get().db.alias, ...(next.alias ?? {}) } }, versi: get().versi + 1 }),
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

    simpanPembelian: (input, { totalNota, rawText, fotoIds, ocr, ocrGt }) => {
      let rec!: Pembelian;
      ubah((db) => {
        const clientId = idBaru();
        rec = applyPurchase(db, input) as Pembelian;
        rec.items.forEach((it, i) => { it.teks = input.items[i].teks; });
        const tempo = input.bayar === 'tempo';
        Object.assign(rec, { clientId, lokal: true, totalNota, bayar: tempo ? 'tempo' : 'lunas', jatuhTempo: tempo ? input.jatuhTempo ?? null : null });
        db.outbox.push(buildPayload({ ...input, clientId, totalNota, rawText, fotoIds, ocr, ocrGt }));
        learnAlias(db, input.items);
      });
      set({ status: { state: 'busy', text: `Tersimpan di perangkat: ${rec.items.length} item tersimpan.` } });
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
          // status bayar tetap; jatuh tempo tidak boleh jatuh sebelum tanggal nota yang baru
          const jt = (q.jatuhTempo as string | null) ?? null;
          const jatuhTempo = jt && jt < input.tanggal ? input.tanggal : jt;
          if (rec.bayar === 'tempo') rec.jatuhTempo = jatuhTempo;
          Object.assign(queued, buildPayload({ ...input, clientId: queued.clientId, rawText: q.rawText, fotoIds, totalNota, ocr: q.ocr, ocrGt: q.ocrGt, bayar: q.bayar as StatusBayar | undefined, jatuhTempo }), { fotoUrls });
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
      set({ status: { state: 'busy', text: `Pembelian ${rec.tanggal} dibatalkan, stok dikembalikan.` } });
      void get().runSync();
    },

    // Tandai lunas, jadikan tempo, atau ubah jatuh tempo. Pembelian yang belum terkirim cukup diubah di antreannya.
    ubahBayar: (pembelianId, bayar, jatuhTempo, catatan = '') => {
      const db = get().db;
      const rec = db.pembelian.find((p) => p.id === pembelianId);
      if (rec && baruTerkirim(db, rec)) {
        void get().runSync();
        throw new Error('Pembelian ini baru saja terkirim. Tunggu sinkron selesai, lalu ubah lagi.');
      }
      const payload = buildBayarPayload({ clientId: idBaru(), pembelianId, bayar, jatuhTempo, catatan });
      const cek = validateBayarPayload(payload);
      if (!cek.ok) throw new Error(cek.error);
      if (bayar === 'tempo' && rec && jatuhTempo! < rec.tanggal) throw new Error('Jatuh tempo tidak boleh sebelum tanggal nota.');
      const queued = rec ? antreanPembelian(db, rec) : undefined;
      ubah((db) => {
        applyBayar(db, pembelianId, { bayar, jatuhTempo });
        if (queued) Object.assign(queued, { bayar, jatuhTempo: payload.jatuhTempo });
        else db.outbox.push(payload);
      });
      set({ status: { state: 'busy', text: bayar === 'lunas' ? 'Nota ditandai lunas.' : `Nota tempo sampai ${jatuhTempo}.` } });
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

    pindah: (produkId, dari, ke, qty, alasan) => {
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

    setBatas: (produkId, min) => {
      ubah((db) => {
        db.batas[produkId] = { ...db.batas[produkId], ...min };
        db.outbox.push(buildBatasPayload({ clientId: idBaru(), nama: db.produk[produkId].nama, min }));
      });
      void get().runSync();
    },

    // Satuan dasar + isi per kemasan (1 dus = 40 bks). Stok tidak berubah, hanya cara menampilkan dan konversi di nota.
    setSatuan: (produkId, v) => {
      const p = get().db.produk[produkId];
      if (!p) throw new Error('Produk tidak ditemukan.');
      const payload = buildSatuanPayload({ clientId: idBaru(), nama: p.nama, satuan: v.satuan, kemasan: v.kemasan, isi: v.isi });
      const cek = validateSatuanPayload(payload);
      if (!cek.ok) throw new Error(cek.error);
      ubah((db) => {
        applySatuan(db, produkId, cek.value);
        // kiriman satuan sebelumnya untuk produk yang sama yang belum terkirim: cukup ganti dengan yang terbaru
        db.outbox = db.outbox.filter((o) => !(o.type === 'satuan' && o.nama === p.nama && !o.error));
        db.outbox.push(payload);
      });
      void get().runSync();
    },

    // database simulasi dikosongkan dari Master: data lokal simulasi ikut dikosongkan
    kosongkanLokal: () => {
      set({ db: { ...emptyDb(), outbox: [], opname: [], alias: {}, batas: {}, harga: {}, supplier: [], utang: [] } as Db, versi: get().versi + 1 });
      get().simpan();
      void get().runSync();
    },
  };
});

// Hook bantu
export const produkAktif = (db: Db) => Object.values(db.produk).filter((p) => p.aktif !== false);
export const fotoDari = (rec: Pembelian) => (rec.fotoUrls?.length ? rec.fotoUrls : rec.fotoUrl ? [rec.fotoUrl] : []);
export const stokDari = (db: Db, id: number) => ensureStok(db, id) as Record<string, number>;
export { hariIni };
