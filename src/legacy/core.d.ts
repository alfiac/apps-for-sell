// Deklarasi tipe longgar untuk logika lama (core.js). Perilaku diuji di tests/.
/* eslint-disable */
export declare function parseLine(...args: any[]): any;
export declare function parseQtyLine(...args: any[]): any;
export declare function rapikanQtyLine(...args: any[]): any;
export declare function parseText(...args: any[]): any;
export declare function normKey(...args: any[]): any;
export declare function emptyDb(...args: any[]): any;
export declare function ensureStok(...args: any[]): any;
export declare function findOrCreateProduk(...args: any[]): any;
export declare function applyPurchase(...args: any[]): any;
export declare function applyEdit(...args: any[]): any;
export declare function applyOpname(...args: any[]): any;
export declare function parseAngka(...args: any[]): any;
export declare function validateRow(...args: any[]): any;
export declare function rowToItem(...args: any[]): any;
export declare function rowsFromText(...args: any[]): any;
export declare function rowsFromItems(...args: any[]): any;
export declare function summarizeRows(...args: any[]): any;
export declare function buildPayload(...args: any[]): any;
export declare function buildEditPayload(...args: any[]): any;
export declare function buildOpnamePayload(...args: any[]): any;
export declare function validatePayload(...args: any[]): any;
export declare function validateEditPayload(...args: any[]): any;
export declare function validateOpnamePayload(...args: any[]): any;
export declare function fromServerState(...args: any[]): any;
export declare function isNonItemLine(...args: any[]): any;
export declare function detectTotal(...args: any[]): any;
export declare function similarity(...args: any[]): any;
export declare function bestMatch(...args: any[]): any;
export declare function rowsFromLines(...args: any[]): any;
export declare function rowsFromLinesDetail(...args: any[]): any;
export declare function diffItems(...args: any[]): any;
export declare function checkOcr(...args: any[]): any;
export declare function rekapPengeluaran(...args: any[]): any;
export declare function rentangPeriode(...args: any[]): any;
export declare function barisTumpangTindih(...args: any[]): any;
export declare function buildPindahPayload(...args: any[]): any;
export declare function validatePindahPayload(...args: any[]): any;
export declare function applyPindah(...args: any[]): any;
export declare function detailProduk(...args: any[]): any;
export declare function kartuStok(...args: any[]): any;
export declare const SEBAB_KELUAR: string[];
export declare function buildKeluarPayload(...args: any[]): any;
export declare function validateKeluarPayload(...args: any[]): any;
export declare function applyKeluar(...args: any[]): any;
export declare function kenaikanHarga(...args: any[]): any;
export declare function peringatanNota(...args: any[]): any;
export declare function buildBatasPayload(...args: any[]): any;
export declare function validateBatasPayload(...args: any[]): any;
export declare function perluKulak(...args: any[]): any;
export declare function nilaiStok(...args: any[]): any;
export declare function buildBatalPayload(...args: any[]): any;
export declare function validateBatalPayload(...args: any[]): any;
export declare function applyBatal(...args: any[]): any;
export declare const TOKO_KODE: any;
export declare function setDaftarToko(...args: any[]): any;
export declare function kodeTokoValid(...args: any[]): any;
export declare function rapikanAlokasi(...args: any[]): any;
export declare function bagiToko(...args: any[]): any;
export declare function rapikanAngka(...args: any[]): any;
export declare function parseDiskon(...args: any[]): any;
export declare function cekHarga(...args: any[]): any;
export declare function cariSelisih(...args: any[]): any;
export type StatusBayar = 'lunas' | 'tempo';
export declare const STATUS_BAYAR: StatusBayar[];
export declare function tambahHari(tanggal: string, n: number): string;
export declare function selisihHari(a: string, b: string): number;
export declare function buildBayarPayload(args: { clientId: string; pembelianId: number; bayar: StatusBayar; jatuhTempo?: string | null; catatan?: string }): {
  type: 'bayar'; clientId: string; pembelianId: number; bayar: StatusBayar; jatuhTempo: string | null; catatan: string;
};
export declare function validateBayarPayload(body: unknown):
  | { ok: true; value: { clientId: string; pembelianId: number; bayar: StatusBayar; jatuhTempo: string | null; catatan: string } }
  | { ok: false; error: string };
export declare function applyBayar(db: any, pembelianId: number, ubah: { bayar: StatusBayar; jatuhTempo?: string | null }, waktu?: string): any;
export type NotaUtang = {
  id: number; clientId: string | null; tanggal: string; supplier: string; tokoSimpan: string; total: number; jatuhTempo: string | null;
  lokal: boolean; sisaHari: number | null; status: 'telat' | 'segera' | 'nanti';
};
export type UtangSupplier = { supplier: string; total: number; jumlah: number; telat: number; totalTelat: number; terdekat: string | null };
export type DaftarUtang = {
  nota: NotaUtang[]; perSupplier: UtangSupplier[]; total: number;
  telat: { jumlah: number; total: number }; segera: { jumlah: number; total: number };
};
export declare function daftarUtang(db: any, hariIni: string, segeraHari?: number): DaftarUtang;
export type SatuanProduk = { satuan?: string | null; kemasan?: string | null; isi?: number | null };
export declare function rapikanSatuan(s: unknown): string | null;
export declare function buildSatuanPayload(args: { clientId: string; nama: string; satuan?: string | null; kemasan?: string | null; isi?: number | string | null }): {
  type: 'satuan'; clientId: string; nama: string; satuan: string | null; kemasan: string | null; isi: number | null;
};
export declare function validateSatuanPayload(body: unknown):
  | { ok: true; value: { clientId: string; nama: string; key: string; satuan: string | null; kemasan: string | null; isi: number | null } }
  | { ok: false; error: string };
export declare function applySatuan(db: any, produkId: number, v: SatuanProduk): any;
export declare function formatKemasan(qty: number, produk: SatuanProduk | null | undefined): string;
export declare function kemasanDiTeks(teks: string | null | undefined, kemasan: string | null | undefined): boolean;
export declare function konversiKemasan(
  row: { qty: string; harga: string; alokasi?: Record<string, string> },
  isi: number | null | undefined,
): { qty: string; harga: string; pas: boolean; selisih: number; alokasi?: Record<string, string> } | null;
