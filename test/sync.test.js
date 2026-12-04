import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { makeHandlers } from '../server/handlers.js';
import { syncNow } from '../sync.js';
import { emptyDb, applyPurchase, buildPayload, parseText } from '../core.js';

const schema = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
let pg, h, fotos, uploads;

beforeEach(async () => {
  pg = new PGlite();
  await pg.exec(schema);
  const q = async (t, p = []) => (await pg.query(t, p)).rows;
  uploads = 0;
  h = makeHandlers({
    getQuery: () => q,
    putBlob: async (path) => { uploads++; return { url: 'https://blob.test/' + path }; },
    env: { APP_TOKEN: 'tok' },
  });
  fotos = new Map();
});

// fetch tiruan yang meneruskan ke handler server
function fakeFetch({ down = false } = {}) {
  return async (url, init = {}) => {
    if (down) throw new TypeError('Failed to fetch');
    const req = new Request('https://app.test' + url, init);
    if (url === '/api/state') return h.getStateHandler(req);
    if (url === '/api/pembelian') return h.postPembelian(req);
    if (url === '/api/foto') return h.postFoto(req);
    return new Response('not found', { status: 404 });
  };
}

function deviceWithPurchase({ withFoto = false } = {}) {
  let db = { ...emptyDb(), outbox: [] };
  const input = { tanggal: '2026-12-04', supplier: 'Grosir', tokoSimpan: 'B', items: parseText('Kopi 4 x 1500') };
  applyPurchase(db, input);
  let fotoId = null;
  if (withFoto) {
    fotoId = 'foto-1';
    fotos.set(fotoId, new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }));
  }
  db.outbox.push(buildPayload({ ...input, clientId: 'client-0001', rawText: 'Kopi 4 x 1500', fotoId }));
  const state = { statuses: [] };
  const deps = (over = {}) => ({
    getDb: () => db,
    setDb: (n) => { db = n; },
    saveDb: () => {},
    fotoGet: async (id) => fotos.get(id),
    fotoDel: async (id) => { fotos.delete(id); },
    token: 'tok',
    onStatus: (s, t) => state.statuses.push([s, t]),
    ...over,
  });
  return { getDb: () => db, deps, state };
}

test('offline: pembelian tetap di antrean, status offline', async () => {
  const d = deviceWithPurchase();
  await syncNow(d.deps({ fetch: fakeFetch({ down: true }) }));
  assert.equal(d.getDb().outbox.length, 1);
  assert.equal(d.state.statuses.at(-1)[0], 'offline');
});

test('online: foto di-upload, pembelian terkirim, data lokal diganti data server', async () => {
  const d = deviceWithPurchase({ withFoto: true });
  await syncNow(d.deps({ fetch: fakeFetch() }));
  const db = d.getDb();
  assert.equal(db.outbox.length, 0);
  assert.equal(uploads, 1);
  assert.equal(fotos.size, 0, 'foto lokal dihapus setelah terkirim');
  const [p] = Object.values(db.produk);
  assert.deepEqual(db.stok[p.id], { A: 0, B: 4 });
  assert.match(db.pembelian[0].fotoUrl, /^https:\/\/blob\.test\/nota\//);
  assert.equal(d.state.statuses.at(-1)[0], 'ok');
});

test('sinkron dua kali tidak menggandakan stok', async () => {
  const d = deviceWithPurchase();
  await syncNow(d.deps({ fetch: fakeFetch() }));
  // simulasi: respons hilang, item yang sama dikirim lagi
  d.getDb().outbox.push(buildPayload({ clientId: 'client-0001', tanggal: '2026-12-04', supplier: 'Grosir', tokoSimpan: 'B', items: parseText('Kopi 4 x 1500') }));
  await syncNow(d.deps({ fetch: fakeFetch() }));
  const db = d.getDb();
  const [p] = Object.values(db.produk);
  assert.equal(db.stok[p.id].B, 4);
  assert.equal(db.outbox.length, 0);
});

test('token salah: antrean tidak berubah, status error', async () => {
  const d = deviceWithPurchase();
  await syncNow(d.deps({ fetch: fakeFetch(), token: 'salah' }));
  assert.equal(d.getDb().outbox.length, 1);
  assert.deepEqual(d.state.statuses.at(-1)[0], 'error');
  assert.match(d.state.statuses.at(-1)[1], /Token/);
});
