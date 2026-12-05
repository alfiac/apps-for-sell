import { test } from 'vitest';
import assert from 'node:assert/strict';
import { parseLine, parseText, emptyDb, applyPurchase, ensureStok } from '../src/legacy/core.js';

test('parse "nama qty x harga"', () => {
  const r = parseLine('Indomie Goreng 5 x 3500');
  assert.equal(r.error, null);
  assert.equal(r.nama, 'Indomie Goreng');
  assert.equal(r.qty, 5);
  assert.equal(r.harga, 3500);
});

test('parse tanpa x dan harga dengan titik ribuan', () => {
  const r = parseLine('Gula Pasir 2 * 14.000');
  assert.equal(r.error, null);
  assert.equal(r.qty, 2);
  assert.equal(r.harga, 14000);
});

test('baris tidak dikenali diberi error, bukan dilewati diam-diam', () => {
  const r = parseLine('Gula 1 kg 15000');
  assert.notEqual(r.error, null);
});

test('parseText mengabaikan baris kosong', () => {
  const rows = parseText('A 1 x 100\n\n  \nB 2 x 200');
  assert.equal(rows.length, 2);
});

test('stok toko A dan B selalu terisi (minimal 0)', () => {
  const db = emptyDb();
  applyPurchase(db, {
    supplier: 'Grosir X',
    tokoSimpan: 'A',
    items: parseText('Indomie 5 x 3500'),
  });
  const pid = Object.keys(db.produk)[0];
  assert.equal(db.stok[pid].A, 5);
  assert.equal(db.stok[pid].B, 0);
});

test('pembelian ke toko B menambah stok B, bukan A', () => {
  const db = emptyDb();
  applyPurchase(db, { tokoSimpan: 'A', items: parseText('Indomie 5 x 3500') });
  applyPurchase(db, { tokoSimpan: 'B', items: parseText('indomie  3 x 3500') });
  const pid = Object.keys(db.produk)[0];
  assert.equal(Object.keys(db.produk).length, 1, 'nama sama (beda spasi/kapital) dianggap produk yang sama');
  assert.equal(db.stok[pid].A, 5);
  assert.equal(db.stok[pid].B, 3);
});

test('pembelian ditolak jika ada baris error, db tidak berubah', () => {
  const db = emptyDb();
  assert.throws(() =>
    applyPurchase(db, { tokoSimpan: 'A', items: parseText('Gula 1 kg 15000') }),
  );
  assert.equal(db.pembelian.length, 0);
  assert.equal(Object.keys(db.produk).length, 0);
});

test('toko harus A atau B', () => {
  const db = emptyDb();
  assert.throws(() => applyPurchase(db, { tokoSimpan: 'C', items: parseText('X 1 x 1') }));
});

test('ensureStok mengisi nilai yang hilang', () => {
  const db = emptyDb();
  db.stok[7] = { A: 2 };
  const row = ensureStok(db, 7);
  assert.equal(row.A, 2);
  assert.equal(row.B, 0);
});
