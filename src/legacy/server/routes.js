// Semua endpoint /api/<nama> dalam satu fungsi Vercel.
// Paket Hobby Vercel membatasi 12 fungsi per deploy, jadi endpoint tidak dibuat satu file per fungsi.
import { json } from './http.js';

// Mode dari header x-kulak-mode, atau ?mode=simulasi (untuk tautan foto)
export function modeDari(request) {
  const h = request.headers.get('x-kulak-mode');
  if (h) return h === 'simulasi' ? 'simulasi' : 'utama';
  return new URL(request.url).searchParams.get('mode') === 'simulasi' ? 'simulasi' : 'utama';
}

export function makeRouter(handlers) {
  const routes = {
  'POST foto': handlers.postFoto,
  'GET foto-lihat': handlers.getFotoLihat,
  'GET health': handlers.healthHandler,
  'GET laporan': handlers.getLaporanHandler,
  'POST master-action': handlers.postMasterAction,
  'POST master-login': handlers.postMasterLogin,
  'GET master-table': handlers.getMasterTable,
  'POST opname': handlers.postOpname,
  'POST pembelian': handlers.postPembelian,
  'POST pembelian-edit': handlers.postEdit,
  'POST pembelian-foto': handlers.postFotoSusulan,
  'POST pindah': handlers.postPindah,
  'POST keluar': handlers.postKeluar,
  'GET kartu-stok': handlers.getKartuStokHandler,
  'POST batas': handlers.postBatas,
  'POST satuan': handlers.postSatuan,
  'POST pembelian-batal': handlers.postBatal,
  'POST pembelian-bayar': handlers.postBayar,
  'GET revisi': handlers.getRevisiHandler,
  'GET state': handlers.getStateHandler,
  };
  return async function route(request) {
    const name = new URL(request.url).pathname.replace(/^\/api\//, '').replace(/\/$/, '');
    const fn = routes[`${request.method} ${name}`];
    if (fn) return fn(request);
    const ada = Object.keys(routes).some((k) => k.endsWith(` ${name}`));
    return json({ error: ada ? 'Metode tidak diizinkan.' : 'Endpoint tidak ditemukan.' }, ada ? 405 : 404);
  };
}
