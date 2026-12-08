import { test, beforeEach } from 'vitest';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { savePembelian, getState } from '../src/legacy/server/repo.js';
import { makeHandlers } from '../src/legacy/server/handlers.js';
import { validatePayload, fromServerState, buildPayload, parseText } from '../src/legacy/core.js';

const schema = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
let pg;
let q;

beforeEach(async () => {
  pg = new PGlite();
  await pg.exec(schema);
  q = async (text, params = []) => (await pg.query(text, params)).rows;
});

const payload = (over = {}) =>
  validatePayload({
    clientId: 'dev1-0001',
    tanggal: '2026-12-04',
    supplier: 'Grosir Makmur',
    tokoSimpan: 'A',
    rawText: 'Indomie 5 x 3500',
    items: [{ nama: 'Indomie', qty: 5, harga: 3500 }],
    ...over,
  }).value;

async function stokOf(nama) {
  const s = await getState(q);
  return s.produk.find((p) => p.nama.toLowerCase() === nama.toLowerCase());
}

test('simpan pembelian: produk dibuat, stok A bertambah, stok B ada dengan 0', async () => {
  const r = await savePembelian(q, payload());
  assert.equal(r.duplikat, false);
  assert.equal(r.jumlahItem, 1);
  const p = await stokOf('Indomie');
  assert.equal(Number(p.stok_a), 5);
  assert.equal(Number(p.stok_b), 0);
});

test('kirim ulang clientId yang sama tidak menggandakan stok', async () => {
  await savePembelian(q, payload());
  const r2 = await savePembelian(q, payload());
  assert.equal(r2.duplikat, true);
  assert.equal(Number((await stokOf('Indomie')).stok_a), 5);
  const items = await q('SELECT count(*)::int AS n FROM pembelian_item');
  assert.equal(items[0].n, 1);
});

test('pembelian ke toko B memakai produk yang sama (beda kapital/spasi)', async () => {
  await savePembelian(q, payload());
  await savePembelian(q, payload({ clientId: 'dev1-0002', tokoSimpan: 'B', items: [{ nama: 'INDOMIE ', qty: 3, harga: 3600 }] }));
  const s = await getState(q);
  assert.equal(s.produk.length, 1);
  assert.equal(Number(s.produk[0].stok_a), 5);
  assert.equal(Number(s.produk[0].stok_b), 3);
});

test('nama sama dua kali dalam satu nota: stok dijumlah, item tetap dua baris', async () => {
  await savePembelian(q, payload({ items: [
    { nama: 'Gula', qty: 2, harga: 14000 },
    { nama: 'gula', qty: 1, harga: 14500 },
  ] }));
  assert.equal(Number((await stokOf('Gula')).stok_a), 3);
  const s = await getState(q);
  assert.equal(s.pembelian[0].items.length, 2);
  assert.equal(Number(s.pembelian[0].total), 42500);
});

test('getState -> fromServerState menghasilkan db lokal yang benar', async () => {
  await savePembelian(q, payload({ fotoUrl: 'https://example.public.blob.vercel-storage.com/nota/a.jpg' }));
  const db = fromServerState(await getState(q));
  const [prod] = Object.values(db.produk);
  assert.deepEqual(db.stok[prod.id], { A: 5, B: 0 });
  assert.equal(db.pembelian[0].tanggal, '2026-12-04');
  assert.equal(db.pembelian[0].tokoSimpan, 'A');
  assert.equal(db.pembelian[0].fotoUrl, 'https://example.public.blob.vercel-storage.com/nota/a.jpg');
  assert.ok(db.nextId > prod.id);
});

test('payload dari perangkat (buildPayload) lolos validasi server', () => {
  const p = buildPayload({
    clientId: 'abcdef12-3456', tanggal: '2026-12-04', supplier: ' X ', tokoSimpan: 'B',
    items: parseText('Kopi 2 x 1500'), rawText: 'Kopi 2 x 1500', fotoId: null,
  });
  const v = validatePayload(p);
  assert.equal(v.ok, true);
  assert.equal(v.value.supplier, 'X');
  assert.equal(v.value.total, 3000);
});

test('validasi menolak data buruk', () => {
  assert.equal(validatePayload({ ...payload(), tokoSimpan: 'toko salah!' }).ok, false);
  assert.equal(validatePayload({ ...payload(), tanggal: '04-12-2026' }).ok, false);
  assert.equal(validatePayload({ ...payload(), items: [{ nama: 'X', qty: 0, harga: 1 }] }).ok, false);
  assert.equal(validatePayload({ ...payload(), fotoUrl: 'javascript:alert(1)' }).ok, false);
});

// ---------- handler HTTP ----------
const req = (url, init = {}) => new Request('https://app.test' + url, init);

test('handler: token wajib bila APP_TOKEN di-set', async () => {
  const h = makeHandlers({ getQuery: () => q, putBlob: async () => ({}), env: { APP_TOKEN: 'rahasia' } });
  assert.equal((await h.getStateHandler(req('/api/state'))).status, 401);
  const ok = await h.getStateHandler(req('/api/state', { headers: { 'x-app-token': 'rahasia' } }));
  assert.equal(ok.status, 200);
});

test('handler: POST pembelian 201 lalu 200 untuk duplikat, 400 untuk data salah', async () => {
  const h = makeHandlers({ getQuery: () => q, putBlob: async () => ({}), env: {} });
  const body = JSON.stringify(payload());
  const post = (b) => h.postPembelian(req('/api/pembelian', { method: 'POST', body: b, headers: { 'content-type': 'application/json' } }));
  assert.equal((await post(body)).status, 201);
  assert.equal((await post(body)).status, 200);
  assert.equal((await post('{"x":1}')).status, 400);
  assert.equal((await post('bukan json')).status, 400);
});

test('handler: upload foto meneruskan ke blob, menolak tipe salah', async () => {
  let saved;
  const h = makeHandlers({
    getQuery: () => q,
    putBlob: async (path, data, opts) => { saved = { path, size: data.length, opts }; return { url: 'https://blob.test/' + path }; },
    env: {},
  });
  const img = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const r = await h.postFoto(req('/api/foto', { method: 'POST', body: img, headers: { 'content-type': 'image/jpeg' } }));
  assert.equal(r.status, 201);
  assert.match((await r.json()).url, /^https:\/\/blob\.test\/nota\/.+\.jpg$/);
  assert.equal(saved.size, 7);
  assert.equal(saved.opts.access, 'public');
  const bad = await h.postFoto(req('/api/foto', { method: 'POST', body: 'x', headers: { 'content-type': 'text/plain' } }));
  assert.equal(bad.status, 415);
});
