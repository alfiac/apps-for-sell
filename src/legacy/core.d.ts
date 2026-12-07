// Tipe untuk logika lama (core.js). Perilaku diuji di tests/, bentuk tipe dicek di tests/core-tipe.test.ts.
// Tipe di sini sengaja struktural (tidak mengimpor src/lib/store.ts) supaya core.js tetap bisa dipakai
// server dan HP. Db di store.ts cocok dengan DbInti, jadi bisa langsung dioper ke fungsi di bawah.

// ---------- Data dasar ----------
export type TokoKode = 'A' | 'B';
export type SebabKeluar = 'rusak' | 'hilang' | 'lainnya';
export type StokToko = { A: number; B: number };
export type BatasToko = { A: number | null; B: number | null };
export type HargaProduk = { terakhir: number | null; rata: number | null };
export type ProdukInti = { id: number; nama: string; key: string; aktif?: boolean };
export type ItemBeli = { produkId?: number; nama: string; teks?: string; qty: number; harga: number };
export type PembelianInti = {
  id: number; tanggal: string; supplier: string; tokoSimpan: TokoKode; total: number; items: ItemBeli[]; revisi?: number;
};
/** Bentuk db minimal yang dipakai core.js. Db di store.ts adalah perluasannya. */
export type DbInti = {
  nextId: number;
  produk: Record<number, ProdukInti>;
  stok: Record<number, StokToko>;
  pembelian: PembelianInti[];
  batas?: Record<number, BatasToko>;
  harga?: Record<number, HargaProduk>;
};
/** Db baru dari emptyDb(): semua koleksi masih kosong (never), jadi cocok dioper ke tipe db mana pun. */
export type DbKosong = {
  nextId: number; produk: Record<number, never>; stok: Record<number, never>; pembelian: never[];
  batas: Record<number, never>; harga: Record<number, never>;
};
/** Riwayat pembelian dari HP (tokoSimpan) atau dari server (toko). */
export type PembelianRiwayat = {
  id?: number; tanggal: string; supplier?: string | null; tokoSimpan?: string; toko?: string; total?: number | string;
  items?: { produkId?: number | string | null; nama: string; qty: number | string; harga: number | string }[];
};

export declare const TOKO_KODE: readonly TokoKode[];
export declare const SEBAB_KELUAR: readonly SebabKeluar[];

// ---------- Baca nota (parser) ----------
export type HasilBaris =
  | { raw: string; nama: string; qty: number; harga: number; subtotal?: number; error: null }
  | { raw: string; nama: string; qty: number | null; harga: number | null; subtotal?: number | null; error: string };
export type HasilBarisQty = { qty: number; harga: number; subtotal: number | null };
export type Diskon = { rupiah: number; persen?: undefined } | { persen: number; rupiah?: undefined };

export declare function rapikanAngka(line: unknown): string;
export declare function rapikanQtyLine(line: unknown): string;
export declare function parseLine(line: unknown): HasilBaris | null;
export declare function parseQtyLine(line: unknown): HasilBarisQty | null;
export declare function parseText(text: unknown): HasilBaris[];
export declare function parseDiskon(line: unknown): Diskon | null;
export declare function isNonItemLine(line: unknown): boolean;
export declare function detectTotal(lines: readonly string[]): number | null;
export declare function normKey(nama: unknown): string;
export declare function similarity(a: unknown, b: unknown): number;
export declare function bestMatch(
  nama: string, produkList: Iterable<{ nama: string; key: string }>, min?: number,
): { nama: string; score: number } | null;
export declare function barisTumpangTindih(sebelum: readonly string[], berikut: readonly string[], maks?: number): number;

// ---------- Tabel nota (editor) ----------
/** Baris tabel nota: semua angka masih teks dari input. */
export type BarisEditor = { nama: string; qty: string; harga: string };
export type BarisNota = BarisEditor & {
  teks: string; peringatan?: string; saranHarga?: string; saranQty?: string; diskon?: string;
  /** keyakinan OCR terendah (0-100) dari baris teks pembentuknya; tidak ada = diketik / sudah dicek */
  conf?: number;
  /** qty dan harga persis hasil bacaan OCR (sebelum diubah pengguna), untuk mempelajari koreksi per supplier */
  asli?: { qty: string; harga: string };
};
export type StatusBarisNota = {
  jenis: 'satu' | 'nama' | 'qty' | 'yatim-nama' | 'yatim-qty' | 'diskon' | 'lain';
  pasang?: number;
};
export type OpsiBaris = { yatim?: boolean; conf?: readonly (number | null | undefined)[] };
export type GalatBaris = Partial<Record<'nama' | 'qty' | 'harga', string>>;
export type RingkasanBaris = { total: number; errors: number; totalNota: number | null; selisih: number | null };

export declare function parseAngka(str: unknown, opsi?: { desimal?: boolean }): number;
export declare function validateRow(row: { nama?: unknown; qty?: unknown; harga?: unknown }): GalatBaris;
export declare function rowToItem(row: { nama: unknown; qty: unknown; harga: unknown }): { nama: string; qty: number; harga: number };
export declare function rowsFromText(text: unknown): BarisEditor[];
export declare function rowsFromItems(items: readonly { nama: string; qty: number; harga: number }[]): BarisEditor[];
export declare function rowsFromLinesDetail(
  lines: readonly string[], alias?: Record<string, string>, opsi?: OpsiBaris,
): { rows: BarisNota[]; status: (StatusBarisNota | null)[] };
export declare function rowsFromLines(lines: readonly string[], alias?: Record<string, string>, opsi?: OpsiBaris): BarisNota[];
export declare const BATAS_CONF_BARIS: number;
export declare function barisRagu(row: { conf?: number } | null | undefined, batas?: number): boolean;
export declare function daftarRagu(rows: readonly { conf?: number }[], batas?: number): number[];
export declare function confBarisPakai(refs: readonly { teks: string; asli: string; conf: number }[]): number | null;
// ---------- Koreksi angka per supplier ----------
export type JenisKoreksi = 'qty' | 'harga';
export type KoreksiAngka = { jenis: JenisKoreksi; dari: number; ke: number };
export type KoreksiTersimpan = KoreksiAngka & { jumlah: number };
/** { [supplierKey]: koreksi yang pernah terjadi, paling sering dulu } */
export type PetaKoreksi = Record<string, KoreksiTersimpan[]>;
export declare const JENIS_KOREKSI: readonly JenisKoreksi[];
export declare function angkaMiripSalahBaca(dari: number, ke: number): boolean;
export declare function koreksiDariRows(
  rows: readonly { qty: string; harga: string; diskon?: string; asli?: { qty: string; harga: string } }[], maks?: number,
): KoreksiAngka[];
export declare function saranKoreksi(
  row: { qty: string; harga: string; diskon?: string; asli?: { qty: string; harga: string } } | null | undefined,
  daftar: readonly KoreksiTersimpan[] | null | undefined,
): KoreksiTersimpan[];
export declare function pelajariKoreksi(peta: PetaKoreksi, supplierKey: string, koreksi: readonly KoreksiAngka[] | null | undefined): PetaKoreksi;
export declare function kelompokKoreksi(rows: readonly { supplier_key: string; jenis: string; dari: number | string; ke: number | string; jumlah?: number | string }[] | null | undefined): PetaKoreksi;
export declare function bersihkanKoreksi(koreksi: unknown): KoreksiAngka[];
export declare function summarizeRows(rows: readonly { nama?: unknown; qty?: unknown; harga?: unknown }[], totalNotaStr: unknown): RingkasanBaris;

// ---------- Harga ----------
export type UbahHarga = { dari: number; persen: number } | null;
export type CekHargaHasil = {
  terakhir: number | null;
  termurah: { harga: number; supplier: string; tanggal: string } | null;
  naik: UbahHarga;
  turun: UbahHarga;
  salahBaca: { saran: number | null } | null;
};
export type SaranSelisih =
  | { jenis: 'qty' | 'harga'; i: number; nilai: number; teks: string }
  | { jenis: 'dobel'; i: number; nilai?: undefined; teks: string }
  | { jenis: 'terlewat'; i?: undefined; nilai: number; teks: string };

export declare function cekHarga(
  pembelian: readonly PembelianRiwayat[] | null | undefined, produk: ProdukInti | null | undefined, harga: number,
  opsi?: { batasPersen?: number; kecualiId?: number | null },
): CekHargaHasil;
export declare function kenaikanHarga(
  pembelian: readonly PembelianRiwayat[] | null | undefined, produk: ProdukInti | null | undefined, harga: number,
  batasPersen: number, kecualiId?: number | null,
): { dari: number; persen: number } | null;
export declare function cariSelisih(rows: readonly { nama?: unknown; qty?: unknown; harga?: unknown }[], selisih: number, maks?: number): SaranSelisih[];

// ---------- Produk dan laporan ----------
export type RiwayatBeli = { tanggal: string; supplier: string; toko: string | undefined; qty: number; harga: number };
export type DetailProduk = {
  riwayat: RiwayatBeli[]; jumlahBeli: number; qtyTotal: number;
  hargaTerakhir: number | null; hargaRata: number | null; hargaMin: number | null; hargaMax: number | null;
};
export type TitikHarga = { tanggal: string; harga: number; qty: number; supplier: string; jumlahBeli: number; berubah: number | null };
export type SeriHarga = {
  titik: TitikHarga[]; terpotong: number;
  awal: number | null; akhir: number | null; min: number | null; max: number | null;
  persen: number | null; lonjakan: TitikHarga | null;
};
export type Rekap = {
  dari: string | null; sampai: string | null; total: number; jumlahNota: number; rataPerNota: number;
  perHari: { tanggal: string; total: number; nota: number }[];
  perBulan: { bulan: string; total: number; nota: number }[];
  perSupplier: { nama: string; total: number; nota: number }[];
  perToko: StokToko;
  produkTerbesar: { nama: string; total: number; qty: number }[];
  perubahanHarga: { nama: string; awal: number; akhir: number; selisih: number; persen: number }[];
};
export type Periode = 'bulan-ini' | 'bulan-lalu' | '3-bulan' | 'tahun-ini' | '7-hari' | 'semua';
export type MutasiDenganSaldo<T> = Omit<T, 'delta'> & { delta: number; saldoA: number; saldoB: number; saldo: number };
export type NilaiStokHasil = {
  A: number; B: number; total: number; tanpaHarga: number;
  produk: { produkId: number; nama: string; harga: number; nilaiA: number; nilaiB: number; nilai: number }[];
};
export type PerluKulak = { produkId: number; nama: string; toko: TokoKode; stok: number; min: number; kurang: number };
export type DiffItem<T> = { status: 'sama' | 'ubah' | 'tambah' | 'hapus'; sebelum: T | null; sesudah: T | null };

export declare function detailProduk(pembelian: readonly PembelianRiwayat[] | null | undefined, produk: { id: number; key: string }): DetailProduk;
export declare function seriHarga(
  riwayat: readonly { tanggal: string; harga: number | string; qty?: number | string; supplier?: string }[] | null | undefined,
  opsi?: { maks?: number },
): SeriHarga;
export declare function jalurGrafik(
  titik: readonly { harga: number }[] | null | undefined, ukuran: { lebar: number; tinggi: number; pad?: number },
): { pos: { x: number; y: number }[]; d: string };
export declare function rekapPengeluaran(pembelian: readonly PembelianRiwayat[] | null | undefined, dari: string | null, sampai: string | null): Rekap;
export declare function rentangPeriode(periode: Periode | (string & {}), hariIni: string): { dari: string | null; sampai: string | null };
export declare function kartuStok<T extends { toko: string; delta: number | string }>(mutasi: readonly T[] | null | undefined): MutasiDenganSaldo<T>[];
export declare function nilaiStok(
  db: Pick<DbInti, 'produk' | 'stok' | 'harga'>, cara?: 'terakhir' | 'rata', hargaLokal?: (p: ProdukInti) => number | null,
): NilaiStokHasil;
export declare function perluKulak(db: Pick<DbInti, 'produk' | 'stok' | 'batas'>): PerluKulak[];
export declare function peringatanNota(
  nota: { tanggal: string; toko: TokoKode; items: readonly { nama: string }[] },
  opname: readonly { nama: string; tokoKode: string; waktu?: string }[] | null | undefined,
  hariIni: string, batasHari?: number,
): string[];
export declare function diffItems<T extends { nama: string; teks?: string; qty: number | string; harga: number | string }>(
  before?: readonly T[], after?: readonly T[],
): DiffItem<T>[];
export declare function checkOcr(ocr: unknown, gt: unknown): string | null;

// ---------- Ubah db di HP ----------
export type InputBeli = {
  tanggal?: string; supplier?: string; tokoSimpan: TokoKode;
  items: readonly { nama: string; qty: number; harga: number; error?: string | null; raw?: string }[];
};
export declare function emptyDb(): DbKosong;
export declare function ensureStok(db: Pick<DbInti, 'stok'>, produkId: number | string): StokToko;
export declare function findOrCreateProduk(db: DbInti, nama: string): ProdukInti;
export declare function applyPurchase(db: DbInti, input: InputBeli): PembelianInti;
export declare function applyEdit<T extends PembelianInti>(db: DbInti, rec: T, input: InputBeli): T;
export declare function applyOpname(db: Pick<DbInti, 'stok'>, produkId: number | string, tokoKode: TokoKode, qtyBaru: number): { sebelum: number; sesudah: number };
export declare function applyPindah(db: Pick<DbInti, 'stok'>, produkId: number | string, dari: TokoKode, ke: TokoKode, qty: number): StokToko;
export declare function applyKeluar(db: Pick<DbInti, 'stok'>, produkId: number | string, tokoKode: TokoKode, qty: number): StokToko;
export declare function applyBatal(db: DbInti, rec: PembelianInti): void;
/** Respons GET /api/state (JSON server) → db lokal. Outbox dipertahankan oleh pemanggil. */
export declare function fromServerState(state: any): DbInti & {
  batas: Record<number, BatasToko>; harga: Record<number, HargaProduk>;
  pembelian: (PembelianInti & { clientId: string | null; totalNota: number | null; fotoUrls: string[]; fotoUrl: string | null; revisi: number })[];
  opname: { nama: string; tokoKode: TokoKode; sebelum: number; sesudah: number; alasan: string; waktu?: string }[];
  supplier: string[];
  alias: Record<string, string>;
  koreksi: PetaKoreksi;
};

// ---------- Payload antrean (HP → server) ----------
type ItemPayload = { nama: string; teks: string; qty: number; harga: number };
type InputPayloadNota = {
  clientId: string; tanggal: string; supplier?: string; tokoSimpan: TokoKode;
  items: readonly { nama: string; teks?: string; qty: number; harga: number }[]; totalNota?: number | null;
};
export type PayloadPembelian = {
  type: 'pembelian'; clientId: string; tanggal: string; supplier: string; tokoSimpan: TokoKode; rawText: unknown;
  totalNota: number | null; fotoIds: unknown; fotoUrls: string[]; ocr: unknown; ocrGt: unknown; items: ItemPayload[];
  koreksi?: KoreksiAngka[];
};
export type PayloadEdit = {
  type: 'edit'; clientId: string; pembelianId: number; tanggal: string; supplier: string; tokoSimpan: TokoKode;
  alasan: string; totalNota: number | null; items: ItemPayload[];
};
export type PayloadOpname = { type: 'opname'; clientId: string; nama: string; tokoKode: TokoKode; qtyBaru: number; alasan: string };
export type PayloadPindah = { type: 'pindah'; clientId: string; nama: string; dari: TokoKode; ke: TokoKode; qty: number; alasan: string };
export type PayloadKeluar = { type: 'keluar'; clientId: string; nama: string; tokoKode: TokoKode; qty: number; sebab: SebabKeluar; alasan: string };
export type PayloadBatas = { type: 'batas'; clientId: string; nama: string; minA: number | null; minB: number | null };
export type PayloadBatal = { type: 'batal'; clientId: string; pembelianId: number; alasan: string };

export declare function buildPayload(
  a: InputPayloadNota & { rawText?: unknown; fotoId?: unknown; fotoIds?: unknown; ocr?: unknown; ocrGt?: unknown; koreksi?: readonly KoreksiAngka[] | null },
): PayloadPembelian;
export declare function buildEditPayload(a: InputPayloadNota & { pembelianId: number; alasan?: string }): PayloadEdit;
export declare function buildOpnamePayload(a: { clientId: string; nama: string; tokoKode: TokoKode; qtyBaru: number; alasan?: string }): PayloadOpname;
export declare function buildPindahPayload(a: { clientId: string; nama: string; dari: TokoKode; ke: TokoKode; qty: number; alasan?: string }): PayloadPindah;
export declare function buildKeluarPayload(a: { clientId: string; nama: string; tokoKode: TokoKode; qty: number; sebab: SebabKeluar; alasan?: string }): PayloadKeluar;
export declare function buildBatasPayload(a: { clientId: string; nama: string; minA: number | null; minB: number | null }): PayloadBatas;
export declare function buildBatalPayload(a: { clientId: string; pembelianId: number; alasan?: string }): PayloadBatal;

// ---------- Validasi di server ----------
export type Hasil<T> = { ok: true; value: T } | { ok: false; error: string };
type ItemBersih = { nama: string; key: string; qty: number; harga: number; teks: string; teksKey: string };
type NotaBersih = {
  clientId: string; tanggal: string; supplier: string; supplierKey: string; tokoSimpan: TokoKode;
  totalNota: number | null; total: number; items: ItemBersih[];
};
type Produkan = { clientId: string; nama: string; key: string };

export declare function validatePayload(body: unknown): Hasil<NotaBersih & {
  fotoUrls: string[]; fotoUrl: string | null; rawText: string; ocr: unknown; ocrGt: unknown; koreksi: KoreksiAngka[];
}>;
export declare function validateEditPayload(body: unknown): Hasil<NotaBersih & { pembelianId: number; alasan: string }>;
export declare function validateOpnamePayload(body: unknown): Hasil<Produkan & { tokoKode: TokoKode; qtyBaru: number; alasan: string }>;
export declare function validatePindahPayload(body: unknown): Hasil<Produkan & { dari: TokoKode; ke: TokoKode; qty: number; alasan: string }>;
export declare function validateKeluarPayload(body: unknown): Hasil<Produkan & { tokoKode: TokoKode; qty: number; sebab: SebabKeluar; alasan: string }>;
export declare function validateBatasPayload(body: unknown): Hasil<Produkan & { minA: number | null; minB: number | null }>;
export declare function validateBatalPayload(body: unknown): Hasil<{ clientId: string; pembelianId: number; alasan: string }>;
