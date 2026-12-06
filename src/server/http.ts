// Tipe bersama untuk modul backend. Handler lama (src/legacy/server/handlers.js) dipakai ulang lewat tipe ini.
export type Handler = (request: Request) => Promise<Response>;
export type Handlers = Record<
  | 'healthHandler' | 'getStateHandler' | 'postPembelian' | 'postFoto' | 'postEdit' | 'postOpname'
  | 'getRevisiHandler' | 'postPindah' | 'postBatas' | 'postBatal' | 'postFotoSusulan' | 'getFotoLihat'
  | 'getLaporanHandler' | 'postMasterLogin' | 'getMasterTable' | 'postMasterAction',
  Handler
>;

// Satu rute modul: metode + pola path (tanpa awalan /api/<modul>), ":nama" = parameter.
export type Rute = {
  method: 'GET' | 'POST';
  path: string;
  handle: (request: Request, h: Handlers, params: Record<string, string>) => Promise<Response>;
};

// Salin request dengan query tambahan (mis. tabel dari path ke ?tabel=), body dan header ikut.
export async function denganQuery(request: Request, extra: Record<string, string>): Promise<Request> {
  const url = new URL(request.url);
  for (const [k, v] of Object.entries(extra)) url.searchParams.set(k, v);
  const body = request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer();
  return new Request(url, { method: request.method, headers: request.headers, body });
}
