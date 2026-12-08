// Hitungan bersama untuk beberapa halaman (beranda, stok): nilai stok, perlu kulak, belanja bulan ini.
import { detailProduk, nilaiStok, perluKulak, rekapPengeluaran, rentangPeriode } from '@/legacy/core.js';
import type { Db, Produk, Toko } from '@/lib/store';
import { hariIni } from '@/lib/utils';

export type CaraNilai = 'terakhir' | 'rata';
export const getCaraNilai = (): CaraNilai => { try { return (localStorage.getItem('kulak-cara-nilai') as CaraNilai) || 'terakhir'; } catch { return 'terakhir'; } };
export const setCaraNilai = (c: CaraNilai) => { try { localStorage.setItem('kulak-cara-nilai', c); } catch { /* abaikan */ } };

export type Nilai = { A: number; B: number; perToko: Record<string, number>; total: number; tanpaHarga: number; produk: { produkId: number; nama: string; harga: number; nilai: number }[] };
export type Kulak = { produkId: number; nama: string; toko: Toko; stok: number; min: number; kurang: number };

// harga dari riwayat di HP, dipakai bila server belum punya harga (produk baru yang belum tersinkron)
export const hitungNilai = (db: Db, cara: CaraNilai): Nilai => nilaiStok(db, cara, (p: Produk) => detailProduk(db.pembelian, p).hargaTerakhir);
export const hitungKulak = (db: Db): Kulak[] => perluKulak(db);
export function belanjaBulanIni(db: Db) {
  const { dari, sampai } = rentangPeriode('bulan-ini', hariIni());
  const r = rekapPengeluaran(db.pembelian, dari, sampai);
  return { total: r.total as number, nota: r.jumlahNota as number };
}
