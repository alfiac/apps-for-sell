import type { Rute } from '@/server/http';

// Modul laporan: rekap pengeluaran (?dari=YYYY-MM-DD&sampai=YYYY-MM-DD).
export const rute: Rute[] = [
  { method: 'GET', path: 'pengeluaran', handle: (r, h) => h.getLaporanHandler(r) },
];
