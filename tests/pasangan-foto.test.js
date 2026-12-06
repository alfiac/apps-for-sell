import { test } from 'vitest';
import assert from 'node:assert/strict';
import { rowsFromLinesDetail, rowsFromLines } from '../src/legacy/core.js';

const jenis = (r) => r.status.map((s) => s?.jenis ?? null);

test('pasangan: nama + baris qty berpasangan, barang satu baris, dan baris toko dilewati', () => {
  const r = rowsFromLinesDetail(['TOKO BERKAH JAYA', 'GULA PASIR', '2 KG x 17.500 35.000', 'INDOMIE GORENG 5 x 3.500', 'TOTAL 52.500']);
  assert.deepEqual(jenis(r), ['lain', 'nama', 'qty', 'satu', 'lain']);
  assert.equal(r.status[1].pasang, 2);
  assert.equal(r.status[2].pasang, 1);
  assert.equal(r.rows.length, 2);
});

test('yatim: nama tanpa harga dan harga tanpa nama dikenali; tabel lama tidak berubah', () => {
  const baris = ['INDOMIE GORENG 5 x 3.500', 'KECAP BANGO', 'MINYAK BIMOLI', '2 x 38.000'];
  const r = rowsFromLinesDetail(baris, {}, { yatim: false });
  assert.deepEqual(jenis(r), ['satu', 'yatim-nama', 'nama', 'qty']); // "MINYAK BIMOLI" berpasangan dengan baris di bawahnya
  assert.equal(r.rows.length, 2); // tanpa opsi yatim: kecap hilang dari tabel (perilaku lama)
  const y = rowsFromLines(baris, {}, { yatim: true });
  assert.equal(y.length, 3);
  assert.equal(y[1].nama, 'KECAP BANGO');
  assert.equal(y[1].qty, '');
  assert.match(y[1].peringatan, /belum punya qty dan harga/);
});

test('yatim: harga tanpa nama masuk tabel dengan nama kosong dan peringatan', () => {
  const y = rowsFromLines(['INDOMIE GORENG 5 x 3.500', '4 x 12.000'], {}, { yatim: true });
  assert.equal(y.length, 2);
  assert.equal(y[1].nama, '');
  assert.equal(y[1].qty, '4');
  assert.equal(y[1].harga, '12000');
  assert.match(y[1].peringatan, /belum punya nama/);
});

test('yatim: nama di kepala nota (sebelum barang pertama) tidak ikut masuk tabel', () => {
  const y = rowsFromLines(['TOKO BERKAH JAYA', 'INDOMIE GORENG 5 x 3.500'], {}, { yatim: true });
  assert.equal(y.length, 1);
  assert.equal(y[0].nama, 'INDOMIE GORENG');
});

test('gabung manual: nama dan harga yang terpisah baris sampah menjadi satu barang', () => {
  // OCR menyelipkan baris sampah di antara nama dan harga: tanpa gabung dua-duanya yatim
  const tanpa = rowsFromLinesDetail(['INDOMIE GORENG 5 x 3.500', 'KECAP BANGO', '~~', '2 x 38.000'], {}, { yatim: true });
  assert.deepEqual(jenis(tanpa).filter((j) => j !== 'lain'), ['satu', 'yatim-nama', 'yatim-qty']);
  const digabung = rowsFromLines(['KECAP BANGO 2 x 38.000'], {}, { yatim: true });
  assert.equal(digabung[0].nama, 'KECAP BANGO');
  assert.equal(digabung[0].qty, '2');
});

test('baris "2 KG x 17.500 35.000" adalah baris qty, bukan barang bernama KG', () => {
  const r = rowsFromLinesDetail(['GULA PASIR GULAKU', '2 KG x 17.500 35.000']);
  assert.deepEqual(jenis(r), ['nama', 'qty']);
  assert.equal(r.rows.length, 1);
  assert.deepEqual([r.rows[0].nama, r.rows[0].qty, r.rows[0].harga], ['GULA PASIR GULAKU', '2', '17500']);
});

test('baris qty dengan titik nyasar ("2 KG x. 17.500 35.000") tetap pasangan dari nama di atasnya', () => {
  const r = rowsFromLinesDetail(['GULA PASIR GULAKU', '2 KG x. 17.500 35.000']);
  assert.deepEqual(jenis(r), ['nama', 'qty']);
  assert.equal(r.rows[0].harga, '17500');
});
