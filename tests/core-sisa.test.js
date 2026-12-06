// Fungsi core.js yang sebelumnya belum punya tes sendiri: normKey, rapikanQtyLine, findOrCreateProduk,
// rowToItem, rowsFromItems, rowsFromText, dan pasangan build*Payload → validate*Payload.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  normKey, rapikanQtyLine, findOrCreateProduk, emptyDb, rowToItem, rowsFromItems, rowsFromText,
  buildPayload, validatePayload, buildEditPayload, validateEditPayload, buildOpnamePayload, validateOpnamePayload,
  buildPindahPayload, validatePindahPayload, buildKeluarPayload, validateKeluarPayload,
  buildBatasPayload, validateBatasPayload, buildBatalPayload, validateBatalPayload,
} from '../src/legacy/core.js';

const ID = 'klien-uji-0001';

test('normKey: huruf kecil, spasi dirapikan, nama lain tidak berubah', () => {
  assert.equal(normKey('  Indomie   GORENG '), 'indomie goreng');
  assert.equal(normKey('B29\tSabun'), 'b29 sabun');
  assert.equal(normKey(123), '123');
});

test('rapikanQtyLine: tanda kutip, titik setelah qty, x. dan @ menempel', () => {
  assert.equal(rapikanQtyLine('2. KG x.17.500'), '2 KG x 17.500');
  assert.equal(rapikanQtyLine('3 KG’ x 12.000'), '3 KG x 12.000');
  assert.equal(rapikanQtyLine('1@ 3.5OO'), '1 @ 3.500');
  assert.equal(rapikanQtyLine(null), '');
});

test('findOrCreateProduk: produk lama dipakai lagi lewat key, stok A dan B selalu ada', () => {
  const db = emptyDb();
  const a = findOrCreateProduk(db, ' Gula  Pasir ');
  assert.deepEqual(a, { id: 1, nama: 'Gula  Pasir', key: 'gula pasir' });
  assert.deepEqual(db.stok[1], { A: 0, B: 0 });
  const b = findOrCreateProduk(db, 'GULA PASIR');
  assert.equal(b, a);
  assert.equal(db.nextId, 2);
  findOrCreateProduk(db, 'Teh');
  assert.deepEqual(Object.keys(db.produk), ['1', '2']);
});

test('rowToItem, rowsFromItems, rowsFromText: teks ↔ angka', () => {
  assert.deepEqual(rowToItem({ nama: ' Gula ', qty: '1,5', harga: '14.000' }), { nama: 'Gula', qty: 1.5, harga: 14000 });
  const it = rowToItem({ nama: 'X', qty: 'dua', harga: '' });
  assert.ok(Number.isNaN(it.qty) && Number.isNaN(it.harga));
  assert.deepEqual(rowsFromItems([{ nama: 'Teh', qty: 2, harga: 3500 }]), [{ nama: 'Teh', qty: '2', harga: '3500' }]);
  assert.deepEqual(rowsFromText('Teh 2 x 3.500\nTOKO MAKMUR\n\n'), [
    { nama: 'Teh', qty: '2', harga: '3500' },
    { nama: 'TOKO MAKMUR', qty: '', harga: '' },
  ]);
});

test('payload pembelian dan edit dari HP lolos validasi server', () => {
  const items = [{ nama: ' Gula ', teks: 'GULA PSR', qty: 2, harga: 14000 }, { nama: 'Teh', qty: 1, harga: 3500 }];
  const p = buildPayload({ clientId: ID, tanggal: '2026-12-07', supplier: ' Grosir ', tokoSimpan: 'A', items, fotoId: 'f1', totalNota: 31500 });
  assert.deepEqual(p.fotoIds, ['f1']);
  assert.deepEqual(p.items[1], { nama: 'Teh', teks: 'Teh', qty: 1, harga: 3500 });
  const v = validatePayload(p);
  assert.ok(v.ok, v.error);
  assert.equal(v.value.total, 31500);
  assert.equal(v.value.supplier, 'Grosir');
  assert.equal(v.value.items[0].teksKey, 'gula psr');

  const e = buildEditPayload({ clientId: ID, pembelianId: 5, tanggal: '2026-12-07', supplier: '', tokoSimpan: 'B', items, alasan: ' salah qty ' });
  assert.equal(e.alasan, 'salah qty');
  assert.equal(e.totalNota, null);
  const ve = validateEditPayload(e);
  assert.ok(ve.ok, ve.error);
  assert.equal(ve.value.pembelianId, 5);
  assert.equal(validateEditPayload({ ...e, alasan: '' }).ok, false);
});

test('payload stok (opname, pindah, keluar, batas, batal) lolos validasi server', () => {
  const cek = (v) => { assert.ok(v.ok, v.error); return v.value; };
  assert.equal(cek(validateOpnamePayload(buildOpnamePayload({ clientId: ID, nama: ' Teh ', tokoKode: 'B', qtyBaru: 0, alasan: 'hitung' }))).key, 'teh');
  assert.equal(cek(validatePindahPayload(buildPindahPayload({ clientId: ID, nama: 'Teh', dari: 'A', ke: 'B', qty: 3 }))).qty, 3);
  assert.equal(cek(validateKeluarPayload(buildKeluarPayload({ clientId: ID, nama: 'Teh', tokoKode: 'A', qty: 1, sebab: 'hilang' }))).sebab, 'hilang');
  assert.deepEqual(cek(validateBatasPayload(buildBatasPayload({ clientId: ID, nama: 'Teh', minA: 5, minB: null }))), { clientId: ID, nama: 'Teh', key: 'teh', minA: 5, minB: null });
  assert.equal(cek(validateBatalPayload(buildBatalPayload({ clientId: ID, pembelianId: 9, alasan: 'dobel' }))).pembelianId, 9);
  // alasan kosong ditolak untuk opname dan batal, boleh kosong untuk pindah
  assert.equal(validateOpnamePayload(buildOpnamePayload({ clientId: ID, nama: 'Teh', tokoKode: 'A', qtyBaru: 1 })).ok, false);
  assert.equal(validateBatalPayload(buildBatalPayload({ clientId: ID, pembelianId: 9 })).ok, false);
  assert.equal(validatePindahPayload(buildPindahPayload({ clientId: ID, nama: 'Teh', dari: 'A', ke: 'A', qty: 1 })).ok, false);
});
