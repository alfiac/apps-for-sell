// SATU fungsi Vercel untuk semua /api/* (paket Hobby membatasi 12 fungsi per deploy).
// Pembagian per modul ada di src/server/modules/<modul>/routes.ts, dirangkai oleh src/server/router.ts.
import { json } from '@/legacy/server/http.js';
import { handlersUntuk, pakaiDbLokal } from '@/server/context';
import { buatRouter } from '@/server/router';
import { modeDariHeaders } from '@/server/system/mode';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const routers = new WeakMap<object, (r: Request) => Promise<Response>>();

async function route(request: Request): Promise<Response> {
  const url = new URL(request.url);
  // foto lokal saat next dev (url /dev-foto/<nama> diarahkan ke sini oleh next.config)
  if (url.pathname.startsWith('/api/dev-foto/') && pakaiDbLokal()) {
    const { bacaFotoLokal } = await import('@/server/system/dev-db');
    const f = await bacaFotoLokal(url.pathname.split('/').pop() ?? '');
    return f ? new Response(new Uint8Array(f.data), { headers: { 'content-type': f.type } }) : json({ error: 'Foto tidak ditemukan.' }, 404);
  }
  const mode = modeDariHeaders(request.headers, request.url);
  const h = await handlersUntuk(mode);
  if (!h) {
    if (url.pathname.endsWith('/health')) return (await handlersUntuk('utama'))!.healthHandler(request);
    return json({ error: 'Database simulasi belum diatur. Isi DATABASE_URL_SIMULASI di Vercel.', kode: 'simulasi_belum_diatur' }, 503);
  }
  let r = routers.get(h);
  if (!r) routers.set(h, (r = buatRouter(h)));
  return r(request);
}

export const GET = route;
export const POST = route;
