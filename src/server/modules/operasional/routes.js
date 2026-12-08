// @ts-check
// Modul operasional: pembelian, edit, batal, opname, pindah stok, batas minimum, satuan/kemasan, dan state stok.
/** @type {import('../../http.js').Rute[]} */
export const rute = [
  { method: 'GET', path: 'state', handle: (r, h) => h.getStateHandler(r) },
  { method: 'POST', path: 'pembelian', handle: (r, h) => h.postPembelian(r) },
  { method: 'POST', path: 'pembelian/edit', handle: (r, h) => h.postEdit(r) },
  { method: 'POST', path: 'pembelian/batal', handle: (r, h) => h.postBatal(r) },
  { method: 'POST', path: 'pembelian/bayar', handle: (r, h) => h.postBayar(r) },
  { method: 'GET', path: 'pembelian/revisi', handle: (r, h) => h.getRevisiHandler(r) },
  { method: 'POST', path: 'opname', handle: (r, h) => h.postOpname(r) },
  { method: 'POST', path: 'pindah', handle: (r, h) => h.postPindah(r) },
  { method: 'POST', path: 'keluar', handle: (r, h) => h.postKeluar(r) },
  { method: 'GET', path: 'kartu-stok', handle: (r, h) => h.getKartuStokHandler(r) },
  { method: 'POST', path: 'batas', handle: (r, h) => h.postBatas(r) },
  { method: 'POST', path: 'satuan', handle: (r, h) => h.postSatuan(r) },
];
