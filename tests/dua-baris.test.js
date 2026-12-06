import { test } from 'vitest';
import assert from 'node:assert/strict';
import { parseQtyLine, rowsFromLines } from '../src/legacy/core.js';

test('parseQtyLine: salah baca OCR dirapikan', () => {
  assert.deepEqual(parseQtyLine('2. KG’ x.17.500'), { qty: 2, harga: 17500, subtotal: null });
  assert.deepEqual(parseQtyLine('2 KG x.14.000 28.000'), { qty: 2, harga: 14000, subtotal: 28000 });
});

test('parseQtyLine: tanpa x diterima bila qty × harga = subtotal', () => {
  assert.deepEqual(parseQtyLine('5 3.500 17.500'), { qty: 5, harga: 3500, subtotal: 17500 });
  assert.equal(parseQtyLine('5 3.500 90.000'), null); // jauh beda: bukan baris barang
  // beda satu digit (OCR salah baca): diterima, nanti tampil dengan peringatan + saran harga
  assert.deepEqual(parseQtyLine('5 3.500 18.000'), { qty: 5, harga: 3500, subtotal: 18000 });
  assert.equal(parseQtyLine('TOTAL 45.000'), null);
});

test('rowsFromLines: baris kosong antara nama dan qty dilewati', () => {
  const rows = rowsFromLines(['GULA PASIR', '', '2 KG x 17.500 35.000', 'INDOMIE', '5 x 3.500']);
  assert.equal(rows.length, 2);
  assert.deepEqual([rows[0].nama, rows[0].qty, rows[0].harga], ['GULA PASIR', '2', '17500']);
  assert.deepEqual([rows[1].nama, rows[1].qty, rows[1].harga], ['INDOMIE', '5', '3500']);
});

test('rowsFromLines: nama dan qty salah baca tetap jadi satu baris', () => {
  const rows = rowsFromLines(['GULA PASIR', '2. KG’ x.17.500']);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].nama, 'GULA PASIR');
  assert.equal(rows[0].harga, '17500');
});

import { kenaikanHarga } from '../src/legacy/core.js';

test('kenaikanHarga: bandingkan dengan harga beli terakhir', () => {
  const produk = { id: 1, key: 'gula pasir' };
  const pembelian = [
    { id: 1, tanggal: '2026-12-01', items: [{ produkId: 1, nama: 'Gula Pasir', qty: 2, harga: 14000 }] },
    { id: 2, tanggal: '2026-12-03', items: [{ produkId: 1, nama: 'Gula Pasir', qty: 2, harga: 15000 }] },
  ];
  assert.deepEqual(kenaikanHarga(pembelian, produk, 16500, 10), { dari: 15000, persen: 10 });
  assert.equal(kenaikanHarga(pembelian, produk, 15500, 10), null); // naik 3,3%
  assert.equal(kenaikanHarga(pembelian, produk, 20000, 0), null); // dimatikan
  assert.equal(kenaikanHarga(pembelian, produk, 20000, 10, 2).dari, 14000); // pembelian yang diedit dilewati
  assert.equal(kenaikanHarga([], produk, 20000, 10), null); // belum ada riwayat
});
