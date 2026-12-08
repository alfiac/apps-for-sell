// Master toko di HP: daftar toko, nama tampil, dan toko yang masih aktif.
// Sumber: server (state.toko) lewat db.toko; sebelum sinkron pertama dipakai Toko A dan Toko B.
import { useMemo } from 'react';
import { useKulak, type Db } from '@/lib/store';

export type InfoToko = { kode: string; nama: string; aktif: boolean };
export const TOKO_AWAL: InfoToko[] = [{ kode: 'A', nama: 'Toko A', aktif: true }, { kode: 'B', nama: 'Toko B', aktif: true }];

export const daftarToko = (db: Pick<Db, 'toko'>): InfoToko[] => (db.toko?.length ? db.toko : TOKO_AWAL);
export const namaToko = (db: Pick<Db, 'toko'>, kode: string): string => daftarToko(db).find((t) => t.kode === kode)?.nama ?? `Toko ${kode}`;

export function useToko() {
  const toko = useKulak((s) => s.db.toko);
  return useMemo(() => {
    const semua = toko?.length ? toko : TOKO_AWAL;
    const aktif = semua.filter((t) => t.aktif);
    const nama = (kode: string) => semua.find((t) => t.kode === kode)?.nama ?? `Toko ${kode}`;
    return { semua, aktif, nama, opsi: aktif.map((t) => ({ value: t.kode, label: t.nama })), banyak: aktif.length > 2 };
  }, [toko]);
}
