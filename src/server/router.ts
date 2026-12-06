// Router API: /api/<modul>/<path> ke modul masing-masing. Semua tetap dalam SATU fungsi Vercel
// (app/api/[...path]/route.ts) karena paket Hobby membatasi 12 fungsi.
// Path lama yang datar (/api/state, /api/pembelian, ...) tetap dilayani router lama supaya antrean offline
// di HP dari versi lama tetap terkirim.
import { json } from '@/legacy/server/http.js';
import { makeRouter } from '@/legacy/server/routes.js';
import type { Handlers, Rute } from '@/server/http';
import { rute as system } from '@/server/modules/system/routes';
import { rute as master } from '@/server/modules/master/routes';
import { rute as scanner } from '@/server/modules/scanner/routes';
import { rute as operasional } from '@/server/modules/operasional/routes';
import { rute as laporan } from '@/server/modules/laporan/routes';

export const MODUL: Record<string, Rute[]> = { system, master, scanner, operasional, laporan };

function cocok(pola: string, path: string): Record<string, string> | null {
  const a = pola.split('/');
  const b = path.split('/');
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(':')) params[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}

export function buatRouter(h: Handlers) {
  const lama = makeRouter(h) as (r: Request) => Promise<Response>;
  return async function route(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname.replace(/^\/api\//, '').replace(/\/$/, '');
    const [modul, ...sisa] = path.split('/');
    const daftar = MODUL[modul];
    if (!daftar) return lama(request);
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
