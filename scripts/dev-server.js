// Server lokal untuk mencoba aplikasi lengkap tanpa Neon/Vercel:
//   npm run dev  ->  http://localhost:5173
// Database: PGlite (Postgres di dalam Node), disimpan di folder .data/
//   .data/pg           = data utama      (meniru DATABASE_URL)
//   .data/pg-simulasi  = data simulasi   (meniru DATABASE_URL_SIMULASI)
// Foto: disimpan di .data/foto dan dilayani di /dev-foto/...
// Routing /api memakai server/routes.js yang sama dengan produksi.
import http from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { makeHandlers } from '../src/legacy/server/handlers.js';
import { makeEnsureSchema, SCHEMA_HASH } from '../src/legacy/server/migrate.js';
import { makeRouter, modeDari } from '../src/legacy/server/routes.js';

const root = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const dataDir = join(root, '.data');
const fotoDir = join(dataDir, 'foto');
await mkdir(fotoDir, { recursive: true });

const env = {
  APP_TOKEN: process.env.APP_TOKEN ?? '',
  MASTER_PASSWORD: process.env.MASTER_PASSWORD ?? 'master-lokal',
  DATABASE_URL_SIMULASI: 'lokal', // simulasi selalu tersedia di server lokal
};

function buatHandlers(namaDb, simulasi) {
  const pg = new PGlite(join(dataDir, namaDb));
  const q = async (text, params = []) => (await pg.query(text, params)).rows;
  const tx = (statements) => pg.transaction(async (t) => { for (const [text, params] of statements) await t.query(text, params ?? []); });
  return makeHandlers({
    getQuery: () => q,
    getTx: () => tx,
    putBlob: async (path, data) => {
      const name = `${randomUUID()}${extname(path)}`;
      await writeFile(join(fotoDir, name), data);
      return { url: `/dev-foto/${name}` };
    },
    env,
    ensureSchema: makeEnsureSchema(() => q),
    schemaHash: SCHEMA_HASH,
    blobReady: () => process.env.BLOB_OFF !== '1', // BLOB_OFF=1 untuk mensimulasikan Blob belum diatur
    simulasi,
    fotoPrefix: simulasi ? 'simulasi/' : '',
  });
}

const routeUtama = makeRouter(buatHandlers('pg', false));
const routeSimulasi = makeRouter(buatHandlers('pg-simulasi', true));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks);
      const request = new Request(url, { method: req.method, headers: req.headers, body });
      const r = await (modeDari(request) === 'simulasi' ? routeSimulasi : routeUtama)(request);
      res.writeHead(r.status, Object.fromEntries(r.headers));
      return res.end(Buffer.from(await r.arrayBuffer()));
    }

    const base = url.pathname.startsWith('/dev-foto/') ? fotoDir : root;
    const rel = url.pathname.startsWith('/dev-foto/') ? url.pathname.slice('/dev-foto/'.length) : (url.pathname === '/' ? 'index.html' : url.pathname.slice(1));
    const relDec = decodeURIComponent(rel);
    const file = normalize(join(base, relDec));
    // jangan pernah melayani file tersembunyi (.env, .data) atau node_modules
    const hidden = relDec.split(/[\\/]/).some((seg) => seg.startsWith('.') || seg === 'node_modules');
    if (!file.startsWith(base) || hidden || !existsSync(file)) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(await readFile(file));
  } catch (err) {
    console.error(err);
    res.writeHead(500);
    res.end('error');
  }
}).listen(5173, () => console.log('Kulak Stok dev: http://localhost:5173  (data di .data/, simulasi di .data/pg-simulasi)'));
