import { test } from 'vitest';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { migrate } from '../src/legacy/server/migrate.js';
import { makeHandlers } from '../src/legacy/server/handlers.js';
import { makeRouter, modeDari } from '../src/legacy/server/routes.js';
import { savePembelian } from '../src/legacy/server/repo.js';
import { validatePayload } from '../src/legacy/core.js';

async function dbBaru() {
  const pg = new PGlite();
  const q = async (t, p = []) => (await pg.query(t, p)).rows;
  const tx = (stmts) => pg.transaction(async (t) => { for (const [s, p] of stmts) await t.query(s, p ?? []); });
  await migrate(q);
  return { q, tx };
}
const beli = (id) => validatePayload({ clientId: id, tanggal: '2026-12-05', supplier: 'Grosir', tokoSimpan: 'A', items: [{ nama: 'Indomie', qty: 5, harga: 3500 }] }).value;

test('modeDari: header atau ?mode=simulasi', () => {
  assert.equal(modeDari(new Request('https://x/api/state', { headers: { 'x-kulak-mode': 'simulasi' } })), 'simulasi');
  assert.equal(modeDari(new Request('https://x/api/foto-lihat?u=a&mode=simulasi')), 'simulasi');
  assert.equal(modeDari(new Request('https://x/api/state')), 'utama');
  assert.equal(modeDari(new Request('https://x/api/state', { headers: { 'x-kulak-mode': 'lain' } })), 'utama');
});

test('data simulasi dan utama terpisah; kosongkan hanya di simulasi', async () => {
  const utama = await dbBaru();
  const sim = await dbBaru();
  const env = { MASTER_PASSWORD: 'kunci-uji-123' };
  const hU = makeHandlers({ getQuery: () => utama.q, getTx: () => utama.tx, putBlob: async () => ({}), env, loginDelayMs: 0 });
  const hS = makeHandlers({ getQuery: () => sim.q, getTx: () => sim.tx, putBlob: async () => ({}), env, simulasi: true, loginDelayMs: 0 });
  await savePembelian(utama.q, beli('asli-000001'));
  await savePembelian(sim.q, beli('sim-0000001'));
  await savePembelian(sim.q, beli('sim-0000002'));

  const token = async (h) => (await (await h.postMasterLogin(new Request('https://x', { method: 'POST', body: JSON.stringify({ password: 'kunci-uji-123' }) }))).json()).token;
  const aksi = (h, tok, body) => h.postMasterAction(new Request('https://x', { method: 'POST', body: JSON.stringify(body), headers: { 'x-master-token': tok } }));

  const tU = await token(hU);
  assert.equal((await aksi(hU, tU, { aksi: 'kosongkan', konfirmasi: 'HAPUS SEMUA' })).status, 403, 'database utama tidak bisa dikosongkan');
  const tS = await token(hS);
  assert.equal((await aksi(hS, tS, { aksi: 'kosongkan', konfirmasi: 'hapus' })).status, 400, 'butuh konfirmasi persis');
  assert.equal((await aksi(hS, tS, { aksi: 'kosongkan', konfirmasi: 'HAPUS SEMUA' })).status, 200);

  const n = async (q, t) => (await q(`SELECT count(*)::int n FROM ${t}`))[0].n;
  assert.equal(await n(sim.q, 'pembelian'), 0);
  assert.equal(await n(sim.q, 'produk'), 0);
  assert.equal(await n(sim.q, 'toko'), 2, 'toko tetap ada');
  assert.equal(await n(utama.q, 'pembelian'), 1, 'data asli tidak tersentuh');
  // id mulai lagi dari 1 setelah dikosongkan
  await savePembelian(sim.q, beli('sim-0000003'));
  assert.equal((await sim.q('SELECT id FROM pembelian'))[0].id, 1);
});

test('foto mode simulasi disimpan di folder simulasi/', async () => {
  const sim = await dbBaru();
  let path;
  const h = makeHandlers({ getQuery: () => sim.q, putBlob: async (p) => { path = p; return { url: 'https://b.test/' + p }; }, env: {}, simulasi: true, fotoPrefix: 'simulasi/' });
  const r = await h.postFoto(new Request('https://x', { method: 'POST', body: new Uint8Array([1, 2]), headers: { 'content-type': 'image/jpeg' } }));
  assert.equal(r.status, 201);
  assert.match(path, /^simulasi\/nota\//);
  const health = await (await h.healthHandler()).json();
  assert.equal(health.mode, 'simulasi');
});

test('router simulasi memakai handler sendiri', async () => {
  const dipanggil = [];
  const buat = (nama) => new Proxy({}, { get: (_, k) => async () => { dipanggil.push(`${nama}:${k}`); return new Response('{}'); } });
  const rU = makeRouter(buat('utama'));
  const rS = makeRouter(buat('sim'));
  const pilih = (req) => (modeDari(req) === 'simulasi' ? rS : rU)(req);
  await pilih(new Request('https://x/api/state'));
  await pilih(new Request('https://x/api/state', { headers: { 'x-kulak-mode': 'simulasi' } }));
  assert.deepEqual(dipanggil, ['utama:getStateHandler', 'sim:getStateHandler']);
});
