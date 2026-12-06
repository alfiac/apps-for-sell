import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { migrate } from '../src/legacy/server/migrate.js';
import { makeHandlers } from '../src/legacy/server/handlers.js';
import { TABLES } from '../src/legacy/server/master.js';
import { buatRouter, MODUL } from '../src/server/router';
import type { Handlers } from '../src/server/http';

async function siapkan() {
  const pg = new PGlite();
  const q = async (t: string, p: unknown[] = []) => (await pg.query(t, p)).rows;
  const tx = (stmts: [string, unknown[]?][]) => pg.transaction(async (t) => { for (const [s, p] of stmts) await t.query(s, p ?? []); });
  await migrate(q);
  const h = makeHandlers({ getQuery: () => q, getTx: () => tx, putBlob: async () => ({}), env: { MASTER_PASSWORD: 'kunci-uji-123' }, loginDelayMs: 0 }) as Handlers;
  return buatRouter(h);
}
const req = (path: string, init: RequestInit = {}) => new Request(`https://x/api/${path}`, init);
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  req(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } });

test('modul: lima domain terdaftar', () => {
  assert.deepEqual(Object.keys(MODUL).sort(), ['laporan', 'master', 'operasional', 'scanner', 'system']);
});

test('operasional: pembelian lalu state lewat path modul', async () => {
  const route = await siapkan();
  const beli = { clientId: 'modul-000001', tanggal: '2026-12-06', supplier: 'Grosir', tokoSimpan: 'A', items: [{ nama: 'Indomie', qty: 5, harga: 3500 }] };
  assert.equal((await route(post('operasional/pembelian', beli))).status, 201);
  const s = await (await route(req('operasional/state'))).json();
  assert.equal(s.produk.length, 1);
  // path lama tetap jalan (antrean offline versi lama)
  assert.equal((await route(req('state'))).status, 200);
  const lap = await route(req('laporan/pengeluaran?dari=2026-12-01&sampai=2026-12-31'));
  assert.equal(lap.status, 200);
});

test('master: GET per tabel, password wajib', async () => {
  const route = await siapkan();
  assert.equal((await route(req('master/produk'))).status, 401);
  const { token } = await (await route(post('master/login', { password: 'kunci-uji-123' }))).json();
  for (const tabel of Object.keys(TABLES)) {
    const r = await route(req(`master/${tabel}`, { headers: { 'x-master-token': token } }));
    assert.equal(r.status, 200, tabel);
    assert.equal((await r.json()).tabel, tabel);
  }
  assert.equal((await route(req('master/tidak_ada', { headers: { 'x-master-token': token } }))).status, 400);
});

test('router: 404 dan 405', async () => {
  const route = await siapkan();
  assert.equal((await route(req('operasional/tidak-ada'))).status, 404);
  assert.equal((await route(req('operasional/pembelian'))).status, 405);
  assert.equal((await route(req('system/health'))).status, 200);
});

test('Vercel Hobby: hanya satu route.ts di app/api', () => {
  const cari = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? cari(p) : n === 'route.ts' ? [p] : [];
  });
  assert.equal(cari('src/app').length, 1);
});
