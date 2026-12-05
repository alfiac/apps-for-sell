// Satu fungsi Vercel untuk semua /api/<nama> (Hobby membatasi 12 fungsi per deploy).
// Logika mode (utama/simulasi) dan routing tetap dari src/legacy/server (dipakai ulang, sudah teruji).
// Penggantian per modul (src/server/modules/*) belum dikerjakan; lihat MIGRASI.md.
import { handlers, handlersSimulasi, simulasiSiap } from '@/legacy/server/deps.js';
import { makeRouter, modeDari } from '@/legacy/server/routes.js';
import { json } from '@/legacy/server/http.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const utama = makeRouter(handlers);
const simulasi = makeRouter(handlersSimulasi);

async function route(request: Request): Promise<Response> {
  if (modeDari(request) !== 'simulasi') return utama(request);
  if (!simulasiSiap() && !new URL(request.url).pathname.endsWith('/health')) {
    return json(
      { error: 'Database simulasi belum diatur. Isi DATABASE_URL_SIMULASI di Vercel.', kode: 'simulasi_belum_diatur' },
      503,
    );
  }
  return simulasi(request);
}

export const GET = route;
export const POST = route;
