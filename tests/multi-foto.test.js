import { test, beforeEach } from 'vitest';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { migrate } from '../src/legacy/server/migrate.js';
import { makeHandlers } from '../src/legacy/server/handlers.js';
import { syncNow } from '../src/legacy/sync.js';
import { emptyDb, applyPurchase, buildPayload, parseText, validatePayload, checkOcr, barisTumpangTindih, fromServerState } from '../src/legacy/core.js';
import { getState } from '../src/legacy/server/repo.js';

let pg, q, fotos, uploads, blobSiap, h;
beforeEach(async () => {
  pg = new PGlite();
  q = async (t, p = []) => (await pg.query(t, p)).rows;
  await migrate(q);
  fotos = new Map();
  uploads = 0;
  blobSiap = true;
  h = makeHandlers({
    getQuery: () => q,
    putBlob: async (path) => { uploads++; return { url: `https://blob.test/${path}-${uploads}` }; },
    blobReady: () => blobSiap,
    env: {},
  });
});
const fetchKe = () => async (url, init = {}) => {
  const req = new Request('https://app.test' + url, init);
  const map = { '/api/state': h.getStateHandler, '/api/pembelian': h.postPembelian, '/api/foto': h.postFoto, '/api/pembelian-foto': h.postFotoSusulan };
  return map[url] ? map[url](req) : new Response('nf', { status: 404 });
};
function perangkat(fotoIds) {
  let db = { ...emptyDb(), outbox: [] };
  const input = { tanggal: '2026-12-05', supplier: 'Grosir', tokoSimpan: 'A', items: parseText('Kopi 2 x 1500') };
  applyPurchase(db, input);
  for (const id of fotoIds) fotos.set(id, new Blob([new Uint8Array([0xff, 0xd8, 1])], { type: 'image/jpeg' }));
  db.outbox.push(buildPayload({ ...input, clientId: 'multi-00001', fotoIds }));
  const statuses = [];
  const deps = { getDb: () => db, setDb: (n) => { db = n; }, saveDb: () => {}, fotoGet: async (id) => fotos.get(id), fotoDel: async (id) => fotos.delete(id), onStatus: (s, t) => statuses.push([s, t]), fetch: fetchKe() };
  return { deps, get db() { return db; }, statuses };
}

test('tiga foto terkirim semua dan tersimpan berurutan di foto_urls', async () => {
  const d = perangkat(['f1', 'f2', 'f3']);
  await syncNow(d.deps);
  assert.equal(uploads, 3);
  assert.equal(fotos.size, 0);
  const [row] = await q('SELECT foto_url, foto_urls FROM pembelian');
  assert.equal(row.foto_urls.length, 3);
  assert.equal(row.foto_url, row.foto_urls[0]);
  assert.equal(d.db.pembelian[0].fotoUrls.length, 3);
});

test('Blob belum siap: semua foto menyusul sekaligus', async () => {
  blobSiap = false;
  const d = perangkat(['f1', 'f2']);
  await syncNow(d.deps);
  assert.deepEqual(d.db.outbox.map((o) => [o.type, o.fotoIds]), [['foto', ['f1', 'f2']]]);
  blobSiap = true;
  await syncNow(d.deps);
  assert.equal(d.db.outbox.length, 0);
  const [row] = await q('SELECT foto_urls FROM pembelian');
  assert.equal(row.foto_urls.length, 2);
});

test('antrean lama di HP (fotoId tunggal) tetap terkirim', async () => {
  let db = { ...emptyDb(), outbox: [] };
  fotos.set('lama', new Blob([new Uint8Array([1, 2])], { type: 'image/jpeg' }));
  db.outbox.push({ type: 'pembelian', clientId: 'lama-00001', tanggal: '2026-12-05', supplier: '', tokoSimpan: 'B', rawText: '', fotoId: 'lama', fotoUrl: null, items: [{ nama: 'Gula', qty: 1, harga: 1 }] });
  await syncNow({ getDb: () => db, setDb: (n) => { db = n; }, saveDb: () => {}, fotoGet: async (id) => fotos.get(id), fotoDel: async (id) => fotos.delete(id), fetch: fetchKe() });
  assert.equal(db.outbox.length, 0);
  assert.equal((await q('SELECT foto_urls FROM pembelian'))[0].foto_urls.length, 1);
});

test('validasi: maksimal 5 foto; data lama foto_url terbaca sebagai fotoUrls', async () => {
  const base = { clientId: 'abcdefgh-9', tanggal: '2026-12-05', tokoSimpan: 'A', items: [{ nama: 'X', qty: 1, harga: 1 }] };
  assert.equal(validatePayload({ ...base, fotoUrls: Array(6).fill('https://a.b/c') }).ok, false);
  assert.deepEqual(validatePayload({ ...base, fotoUrl: 'https://a.b/c' }).value.fotoUrls, ['https://a.b/c']);
  await q("INSERT INTO pembelian (client_id, tanggal, toko_kode, total, foto_url) VALUES ('lama-x-001', '2026-12-01', 'A', 0, 'https://old/x.jpg')");
  await migrate(q); // migrasi sudah jalan; isi manual di bawah meniru backfill
  await q("UPDATE pembelian SET foto_urls = jsonb_build_array(foto_url) WHERE foto_urls IS NULL AND foto_url IS NOT NULL");
  const db = fromServerState(await getState(q));
  assert.deepEqual(db.pembelian[0].fotoUrls, ['https://old/x.jpg']);
});

test('checkOcr format halaman', () => {
  const hal = (n) => ({ width: 10, height: 10, lines: Array.from({ length: n }, (_, i) => ({ text: `b${i}`, bbox: [0, 0, 1, 1] })) });
  const gt = (n) => Array.from({ length: n }, (_, i) => ({ text: `b${i}`, abaikan: false }));
  assert.equal(checkOcr({ halaman: [hal(2), hal(3)] }, [gt(2), gt(3)]), null);
  assert.match(checkOcr({ halaman: [hal(2), hal(3)] }, [gt(2), gt(2)]), /halaman 2/);
  assert.match(checkOcr({ halaman: [] }, null), /halaman/);
});

test('barisTumpangTindih: baris yang terfoto dua kali terdeteksi', () => {
  const atas = ['TOKO MAKMUR', 'INDOMIE 5 x 3.500 17.500', 'KOPI KPL API 10 x 1.500 15.000', 'GULA 2 x 14.000 28.000'];
  assert.equal(barisTumpangTindih(atas, ['KOPI KPL API 10 x 1.500 15.000', 'GULA 2 x 14.000 28.000', 'TEH 12 x 4.000 48.000']), 2);
  assert.equal(barisTumpangTindih(atas, ['GULA 2 x 14.OOO 28.000', 'TEH 12 x 4.000 48.000']), 1, 'toleran salah baca OCR kecil');
  assert.equal(barisTumpangTindih(atas, ['TEH 12 x 4.000 48.000', 'TOTAL 48.000']), 0);
});
