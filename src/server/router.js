// @ts-check
// Router API: /api/<modul>/<path> ke modul masing-masing. Semua dalam SATU fungsi Vercel (api/index.js)
// karena paket Hobby membatasi 12 fungsi. Path lama yang datar (/api/state, /api/pembelian, ...) tetap
// dilayani router lama supaya antrean offline di HP dari versi lama tetap terkirim.
import { json } from '../legacy/server/http.js';
import { makeRouter } from '../legacy/server/routes.js';
import { rute as system } from './modules/system/routes.js';
import { rute as master } from './modules/master/routes.js';
import { rute as scanner } from './modules/scanner/routes.js';
import { rute as operasional } from './modules/operasional/routes.js';
import { rute as laporan } from './modules/laporan/routes.js';

/** @type {Record<string, import('./http.js').Rute[]>} */
export const MODUL = { system, master, scanner, operasional, laporan };

/** @param {string} pola @param {string} path */
function cocok(pola, path) {
  const a = pola.split('/');
  const b = path.split('/');
  if (a.length !== b.length) return null;
  /** @type {Record<string, string>} */
  const params = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(':')) params[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}

// Path API dari request. Di Vercel, vercel.json menulis ulang /api/<apa saja> ke /api?__path=<apa saja>.
/** @param {Request} request */
export function pathApi(request) {
  const url = new URL(request.url);
  const p = url.searchParams.get('__path') ?? url.pathname.replace(/^\/api\/?/, '');
  return p.replace(/^\/+|\/+$/g, '');
}

/** @param {import('./http.js').Handlers} h */
export function buatRouter(h) {
  const lama = makeRouter(h);
  /** @param {Request} request @returns {Promise<Response>} */
  return async function route(request) {
    const path = pathApi(request);
    const [modul, ...sisa] = path.split('/');
    const daftar = MODUL[modul];
    if (!daftar) {
      // router lama membaca nama dari pathname: pastikan bentuknya /api/<nama>
      const u = new URL(request.url);
      if (u.pathname.replace(/^\/api\/?/, '') !== path) {
        u.pathname = `/api/${path}`;
        u.searchParams.delete('__path');
        const body = request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer();
        return lama(new Request(u, { method: request.method, headers: request.headers, body }));
      }
      return lama(request);
    }
    const rest = sisa.join('/');
    let adaPath = false;
    for (const r of daftar) {
      const params = cocok(r.path, rest);
      if (!params) continue;
      adaPath = true;
      if (r.method === request.method) return r.handle(request, h, params);
    }
    return json({ error: adaPath ? 'Metode tidak diizinkan.' : 'Endpoint tidak ditemukan.' }, adaPath ? 405 : 404);
  };
}

/** @param {Request} request @returns {'utama' | 'simulasi'} */
export function modeDari(request) {
  const h = request.headers.get('x-kulak-mode');
  if (h) return h === 'simulasi' ? 'simulasi' : 'utama';
  return new URL(request.url).searchParams.get('mode') === 'simulasi' ? 'simulasi' : 'utama';
}

/**
 * Router dua mode: utama (DATABASE_URL) dan simulasi (DATABASE_URL_SIMULASI).
 * @param {{ utama: import('./http.js').Handlers, simulasi: import('./http.js').Handlers | null }} set
 */
export function buatRouterMode(set) {
  const utama = buatRouter(set.utama);
  const simulasi = set.simulasi ? buatRouter(set.simulasi) : null;
  /** @param {Request} request */
  return async function route(request) {
    if (modeDari(request) !== 'simulasi') return utama(request);
    if (simulasi) return simulasi(request);
    if (pathApi(request).endsWith('health')) return utama(request);
    return json({ error: 'Database simulasi belum diatur. Isi DATABASE_URL_SIMULASI di Vercel.', kode: 'simulasi_belum_diatur' }, 503);
  };
}
