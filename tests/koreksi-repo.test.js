// Koreksi angka per supplier di server: tersimpan bersama pembelian (satu statement), aman dikirim ulang,
// dan ikut di GET /api/state.
import { test, beforeEach } from 'vitest';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { savePembelian, getState } from '../src/legacy/server/repo.js';
import { buildPayload, validatePayload, fromServerState } from '../src/legacy/core.js';

const schema = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
let pg, q;
beforeEach(async () => {
  pg = new PGlite();
  await pg.exec(schema);
  q = async (t, p = []) => (await pg.query(t, p)).rows;
});

const nota = (clientId, koreksi, supplier = 'Grosir Makmur') => validatePayload(buildPayload({
  clientId, tanggal: '2026-12-08', supplier, tokoSimpan: 'A',
  items: [{ nama: 'Gula Pasir', qty: 5, harga: 17500 }], koreksi,
})).value;

test('koreksi tersimpan per supplier, jumlah bertambah di nota berikutnya', async () => {
  const k = [{ jenis: 'harga', dari: 11500, ke: 17500 }, { jenis: 'qty', dari: 5, ke: 6 }];
  await savePembelian(q, nota('kor-00000001', k));
  await savePembelian(q, nota('kor-00000002', [k[0]]));
  const rows = await q('SELECT supplier_key, jenis, dari::float8 AS dari, ke::float8 AS ke, jumlah FROM koreksi_angka ORDER BY jenis');
  assert.deepEqual(rows, [
    { supplier_key: 'grosir makmur', jenis: 'harga', dari: 11500, ke: 17500, jumlah: 2 },
    { supplier_key: 'grosir makmur', jenis: 'qty', dari: 5, ke: 6, jumlah: 1 },
  ]);
});

test('kirim ulang (client_id sama) tidak menambah jumlah koreksi', async () => {
  const v = nota('kor-00000003', [{ jenis: 'harga', dari: 11500, ke: 17500 }]);
  await savePembelian(q, v);
  const ulang = await savePembelian(q, v);
  assert.equal(ulang.duplikat, true);
  assert.equal((await q('SELECT jumlah FROM koreksi_angka'))[0].jumlah, 1);
});

test('tanpa supplier atau tanpa koreksi: tidak ada yang dicatat, pembelian tetap tersimpan', async () => {
  await savePembelian(q, nota('kor-00000004', [{ jenis: 'harga', dari: 11500, ke: 17500 }], ''));
  await savePembelian(q, nota('kor-00000005', undefined));
  assert.equal((await q('SELECT count(*)::int n FROM koreksi_angka'))[0].n, 0);
  assert.equal((await q('SELECT count(*)::int n FROM pembelian'))[0].n, 2);
});

test('GET state membawa koreksi, dan db lokal mengelompokkannya per supplier', async () => {
  await savePembelian(q, nota('kor-00000006', [{ jenis: 'harga', dari: 11500, ke: 17500 }]));
  const state = await getState(q);
  assert.equal(state.koreksi.length, 1);
  const db = fromServerState(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(db.koreksi, { 'grosir makmur': [{ jenis: 'harga', dari: 11500, ke: 17500, jumlah: 1 }] });
});
