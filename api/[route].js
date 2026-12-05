import { handlers, handlersSimulasi, simulasiSiap } from '../server/deps.js';
import { makeRouter, modeDari } from '../server/routes.js';
import { json } from '../server/http.js';

// Satu fungsi untuk semua /api/<nama> (lihat server/routes.js).
// Header x-kulak-mode: simulasi -> database simulasi; selain itu database utama.
const utama = makeRouter(handlers);
const simulasi = makeRouter(handlersSimulasi);

async function route(request) {
  if (modeDari(request) !== 'simulasi') return utama(request);
  if (!simulasiSiap() && !new URL(request.url).pathname.endsWith('/health')) {
    return json({ error: 'Database simulasi belum diatur. Isi DATABASE_URL_SIMULASI di Vercel.', kode: 'simulasi_belum_diatur' }, 503);
  }
  return simulasi(request);
}
export const GET = route;
export const POST = route;
