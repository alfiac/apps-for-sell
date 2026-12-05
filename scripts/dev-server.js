// Server lokal untuk mencoba aplikasi lengkap tanpa Neon/Vercel:
//   npm run dev  ->  http://localhost:5173
// Database: PGlite (Postgres di dalam Node), disimpan di folder .data/
// Foto: disimpan di .data/foto dan dilayani di /dev-foto/...
import http from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { makeHandlers } from '../server/handlers.js';
import { makeEnsureSchema, SCHEMA_HASH } from '../server/migrate.js';

const root = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const dataDir = join(root, '.data');
const fotoDir = join(dataDir, 'foto');
await mkdir(fotoDir, { recursive: true });

const pg = new PGlite(join(dataDir, 'pg'));
const q = async (text, params = []) => (await pg.query(text, params)).rows;
const tx = (statements) => pg.transaction(async (t) => { for (const [text, params] of statements) await t.query(text, params ?? []); });

const handlers = makeHandlers({
  getQuery: () => q,
  putBlob: async (path, data, opts) => {
    const name = `${randomUUID()}${extname(path)}`;
    await writeFile(join(fotoDir, name), data);
    return { url: `/dev-foto/${name}` };
  },
  getTx: () => tx,
  env: { APP_TOKEN: process.env.APP_TOKEN ?? '', MASTER_PASSWORD: process.env.MASTER_PASSWORD ?? 'master-lokal' },
  ensureSchema: makeEnsureSchema(() => q),
  schemaHash: SCHEMA_HASH,
  blobReady: () => process.env.BLOB_OFF !== '1', // BLOB_OFF=1 untuk mensimulasikan Blob belum diatur
});

const routes = {
  'GET /api/state': handlers.getStateHandler,
  'POST /api/pembelian': handlers.postPembelian,
  'POST /api/foto': handlers.postFoto,
  'POST /api/pembelian-edit': handlers.postEdit,
  'POST /api/opname': handlers.postOpname,
  'GET /api/revisi': handlers.getRevisiHandler,
  'GET /api/health': handlers.healthHandler,
  'GET /api/laporan': handlers.getLaporanHandler,
  'POST /api/pembelian-foto': handlers.postFotoSusulan,
  'GET /api/foto-lihat': handlers.getFotoLihat,
  'POST /api/master-login': handlers.postMasterLogin,
  'GET /api/master-table': handlers.getMasterTable,
  'POST /api/master-action': handlers.postMasterAction,
};
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const route = routes[`${req.method} ${url.pathname}`];
    if (route) {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks);
      const r = await route(new Request(url, { method: req.method, headers: req.headers, body }));
      res.writeHead(r.status, Object.fromEntries(r.headers));
      return res.end(Buffer.from(await r.arrayBuffer()));
    }
    if (url.pathname.startsWith('/api/')) { res.writeHead(404); return res.end('not found'); }

    const base = url.pathname.startsWith('/dev-foto/') ? fotoDir : root;
    const rel = url.pathname.startsWith('/dev-foto/') ? url.pathname.slice('/dev-foto/'.length) : (url.pathname === '/' ? 'index.html' : url.pathname.slice(1));
    const relDec = decodeURIComponent(rel);
    const file = normalize(join(base, relDec));
    const hidden = relDec.split(/[\\/]/).some((seg) => seg.startsWith(".") || seg === "node_modules");
    if (!file.startsWith(base) || hidden || !existsSync(file)) { res.writeHead(404); return res.end("not found"); }
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(await readFile(file));
  } catch (err) {
    console.error(err);
    res.writeHead(500);
    res.end('error');
  }
}).listen(5173, () => console.log('Kulak Stok dev: http://localhost:5173  (data di .data/)'));
