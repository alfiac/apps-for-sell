'use client';

import { useQuery } from '@tanstack/react-query';
import { fromServerState } from '@/legacy/core.js';
import { api, getMode } from '@/lib/api';

export type Produk = { id: number; nama: string; key: string; aktif: boolean };
export type Pembelian = {
  id: number; clientId: string | null; tanggal: string; supplier: string; tokoSimpan: 'A' | 'B'; total: number;
  items: { produkId: number; nama: string; qty: number; harga: number }[];
};
export type Db = {
  produk: Record<number, Produk>; stok: Record<number, { A: number; B: number }>;
  batas: Record<number, { A: number | null; B: number | null }>; pembelian: Pembelian[];
};

// Data stok dari server (sumber kebenaran), di-cache TanStack Query per mode.
export function useStok() {
  return useQuery({
    queryKey: ['state', getMode()],
    queryFn: async () => fromServerState(await api('operasional/state')) as unknown as Db,
  });
}

export const idBaru = () => `web-${crypto.randomUUID()}`;
