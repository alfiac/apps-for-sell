import { test } from 'vitest';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { migrate } from '../src/legacy/server/migrate.js';
import { savePembelian, setBatas, getState } from '../src/legacy/server/repo.js';
import { makeHandlers } from '../src/legacy/server/handlers.js';
import { validatePayload, validateBatasPayload, fromServerState, nilaiStok, perluKulak, emptyDb } from '../src/legacy/core.js';

async function dbBaru() {
  const pg = new PGlite();
  const q = async (t, p = []) => (await pg.query(t, p)).rows;
  await migrate(q);
  return q;
}
const beli = (id, tanggal, toko, items) => validatePayload({ clientId: id, tanggal, supplier: 'Grosir', tokoSimpan: toko, items }).value;

test('state membawa harga terakhir (menurut tanggal nota) dan rata-rata tertimbang', async () => {
  const q = await dbBaru();
  await savePembelian(q, beli('nb-0000001', '2026-12-01', 'A', [{ nama: 'Indomie', qty: 10, harga: 3000 }]));
  await savePembelian(q, beli('nb-0000002', '2026-12-04', 'B', [{ nama: 'Indomie', qty: 30, harga: 3400 }]));
  await savePembelian(q, beli('nb-0000003', '2026-11-20', 'A', [{ nama: 'Indomie', qty: 10, harga: 2800 }])); // nota lama, diinput belakangan
  const db = fromServerState(await getState(q));
  const [p] = Object.values(db.produk);
  assert.equal(db.harga[p.id].terakhir, 3400, 'harga terakhir menurut tanggal nota, bukan urutan input');
  assert.equal(db.harga[p.id].rata, (10 * 3000 + 30 * 3400 + 10 * 2800) / 50);
});

test('setBatas: simpan, ubah, hapus (null); produk tidak dikenal', async () => {
  const q = await dbBaru();
  await savePembelian(q, beli('nb-0000004', '2026-12-04', 'A', [{ nama: 'Gula', qty: 3, harga: 14000 }]));
  const v = (o) => validateBatasPayload({ clientId: 'batas-00001', nama: 'gula', ...o }).value;
  await setBatas(q, v({ minA: 5, minB: 2 }));
  let db = fromServerState(await getState(q));
  let [p] = Object.values(db.produk);
  assert.deepEqual(db.batas[p.id], { A: 5, B: 2 });
  await setBatas(q, v({ minA: null, minB: 4 }));
  db = fromServerState(await getState(q));
  [p] = Object.values(db.produk);
  assert.deepEqual(db.batas[p.id], { A: null, B: 4 });
  assert.equal((await setBatas(q, validateBatasPayload({ clientId: 'batas-00002', nama: 'Tidak Ada', minA: 1 }).value)).notFound, true);
  assert.equal(validateBatasPayload({ clientId: 'batas-00003', nama: 'X', minA: -1 }).ok, false);
  assert.equal(validateBatasPayload({ clientId: 'batas-00003', nama: 'X', minA: '' }).value.minA, null);
});

test('handler batas lewat HTTP', async () => {
  const q = await dbBaru();
  await savePembelian(q, beli('nb-0000005', '2026-12-04', 'A', [{ nama: 'Teh', qty: 1, harga: 1 }]));
  const h = makeHandlers({ getQuery: () => q, putBlob: async () => ({}), env: {} });
  const r = await h.postBatas(new Request('https://x', { method: 'POST', body: JSON.stringify({ clientId: 'batas-00004', nama: 'Teh', minA: 3, minB: null }) }));
  assert.equal(r.status, 200);
});

test('perluKulak: stok <= batas, abaikan produk arsip dan toko tanpa batas', () => {
  const db = emptyDb();
  db.produk = { 1: { id: 1, nama: 'Indomie', key: 'indomie' }, 2: { id: 2, nama: 'Gula', key: 'gula' }, 3: { id: 3, nama: 'Lama', key: 'lama', aktif: false } };
  db.stok = { 1: { A: 2, B: 20 }, 2: { A: 5, B: 0 }, 3: { A: 0, B: 0 } };
  db.batas = { 1: { A: 10, B: 10 }, 2: { A: 5, B: null }, 3: { A: 1, B: 1 } };
  assert.deepEqual(perluKulak(db).map((x) => `${x.nama}:${x.toko}:${x.kurang}`), ['Indomie:A:8', 'Gula:A:0']);
});

test('nilaiStok: per toko, harga terakhir vs rata-rata, stok minus tidak dihitung', () => {
  const db = emptyDb();
  db.produk = { 1: { id: 1, nama: 'Indomie', key: 'indomie' }, 2: { id: 2, nama: 'Gula', key: 'gula' }, 3: { id: 3, nama: 'Baru', key: 'baru' } };
  db.stok = { 1: { A: 10, B: 5 }, 2: { A: -2, B: 3 }, 3: { A: 1, B: 0 } };
  db.harga = { 1: { terakhir: 3400, rata: 3200 }, 2: { terakhir: 14000, rata: 13500 } };
  const t = nilaiStok(db, 'terakhir');
  assert.equal(t.A, 10 * 3400);
  assert.equal(t.B, 5 * 3400 + 3 * 14000);
  assert.equal(t.tanpaHarga, 1, 'produk tanpa harga dihitung terpisah');
  assert.equal(nilaiStok(db, 'rata').total, 15 * 3200 + 3 * 13500);
  assert.equal(nilaiStok(db, 'terakhir', (p) => (p.key === 'baru' ? 500 : null)).tanpaHarga, 0, 'harga lokal dipakai bila server belum punya');
});
