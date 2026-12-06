// @ts-check
// Tipe bersama modul backend. Handler lama (src/legacy/server/handlers.js) dipakai ulang lewat tipe ini.

/** @typedef {(request: Request) => Promise<Response>} Handler */
/** @typedef {Record<string, Handler>} Handlers */
/**
 * Satu rute modul: metode + pola path (tanpa awalan /api/<modul>), ":nama" = parameter.
 * @typedef {{ method: 'GET' | 'POST', path: string, handle: (request: Request, h: Handlers, params: Record<string, string>) => Promise<Response> }} Rute
 */

/**
 * Salin request dengan query tambahan (mis. tabel dari path ke ?tabel=), body dan header ikut.
 * @param {Request} request
 * @param {Record<string, string>} extra
 */
export async function denganQuery(request, extra) {
  const url = new URL(request.url);
  for (const [k, v] of Object.entries(extra)) url.searchParams.set(k, v);
  const body = request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer();
  return new Request(url, { method: request.method, headers: request.headers, body });
}
