import { test } from 'vitest';
import assert from 'node:assert/strict';
import { salinDb } from '../src/lib/salin-db.js';
import { emptyDb, applyPurchase } from '../src/legacy/core.js';

test('salinDb: db dan koleksi tingkat atas jadi referensi baru, isi baris tetap sama', () => {
  const db = { ...emptyDb(), outbox: [], opname: [], alias: {}, batas: {}, harga: {}, supplier: [] };
  applyPurchase(db, { tanggal: '2026-12-06', supplier: 'Grosir', tokoSimpan: 'A', items: [{ nama: 'Gula', qty: 2, harga: 15000 }] });
  const baru = salinDb(db);
  assert.notEqual(baru, db);
  for (const k of ['produk', 'stok', 'pembelian', 'outbox', 'alias', 'batas', 'harga', 'supplier', 'opname']) {
    assert.notEqual(baru[k], db[k], `${k} harus referensi baru`);
    assert.deepEqual(baru[k], db[k], `${k} isinya sama`);
  }
  assert.equal(baru.pembelian[0], db.pembelian[0], 'objek pembelian tidak disalin ulang');
  assert.equal(baru.nextId, db.nextId);
});

test('salinDb: mutasi berikutnya pada salinan tidak mengubah daftar lama', () => {
  const db = { ...emptyDb(), outbox: [] };
  const baru = salinDb(db);
  baru.outbox.push({ clientId: 'x' });
  assert.equal(db.outbox.length, 0);
});
