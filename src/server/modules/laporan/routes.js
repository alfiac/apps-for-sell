// @ts-check
// Modul laporan: rekap pengeluaran (?dari=YYYY-MM-DD&sampai=YYYY-MM-DD).
/** @type {import('../../http.js').Rute[]} */
export const rute = [
  { method: 'GET', path: 'pengeluaran', handle: (r, h) => h.getLaporanHandler(r) },
];
